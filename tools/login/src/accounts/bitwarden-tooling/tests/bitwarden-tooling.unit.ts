import { randomBytes } from 'node:crypto';
import { BWS_VERSION, TOOLING_PROJECT } from 'tools-secrets';
import type { Probe, RunResult } from '../../../account.ts';
import { bitwardenTooling } from '../bitwarden-tooling.ts';

const HOME = '/home/someone';
const token = randomBytes(24).toString('base64url');
const projectId = randomBytes(16).toString('hex');
const ENV = { HOME, PATH: '/usr/bin', [TOOLING_PROJECT.tokenEnv]: token, [TOOLING_PROJECT.projectIdEnv]: projectId };
const listed = (count: number) => JSON.stringify(Array.from({ length: count }, (_unused, n) => ({ key: `KEY_${n}`, value: randomBytes(8).toString('hex') })));
const versionReply = (version: string): RunResult => ({ code: 0, stdout: `bws ${version}\n`, stderr: '' });
// Another release than the repo's: the repo's version with its last part raised by one
const otherVersion = BWS_VERSION.split('.').map((part, n, parts) => (n === parts.length - 1 ? String(Number(part) + 1) : part)).join('.');

type Call = { args: readonly string[]; env: Probe['env'] | undefined };

function probe(reply: RunResult, config?: string, env: Probe['env'] = ENV, version: RunResult = versionReply(BWS_VERSION)): Probe & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    run: (command, args, options) => {
      if (command !== 'bws') {return Promise.reject(new Error(`unexpected ${command}`));}
      calls.push({ args, env: options.env });
      return Promise.resolve(args[0] === '--version' ? version : reply);
    },
    get: () => Promise.reject(new Error('not used')),
    readFile: (path) => (path === `${HOME}/.config/bws/config` && config !== undefined ? Promise.resolve(config) : Promise.reject(Object.assign(new Error('missing'), { code: 'ENOENT' }))),
    env,
  };
}

describe('bitwardenTooling', () => {
  it("passes when bws is the repo's version and lists the tooling project, with the token only in the listing's environment, and names no value", async () => {
    const fake = probe({ code: 0, stdout: listed(2), stderr: '' }, '[profiles.default]\nstate_opt_out = "true"\n');
    expect(await bitwardenTooling.check(fake)).toEqual({ ok: true, identity: `the project in ${TOOLING_PROJECT.projectIdEnv} (2 secrets)`, expirySource: 'none' });
    expect(fake.calls).toEqual([
      { args: ['--version'], env: { HOME, PATH: '/usr/bin', [TOOLING_PROJECT.projectIdEnv]: projectId } },
      { args: ['secret', 'list', projectId, '--output', 'json'], env: { BWS_ACCESS_TOKEN: token, HOME, PATH: '/usr/bin' } },
    ]);
  });

  it("fails without listing when the installed bws is another version, naming both and the repo's install command", async () => {
    const fake = probe({ code: 0, stdout: listed(1), stderr: '' }, undefined, ENV, versionReply(otherVersion));
    expect(await bitwardenTooling.check(fake)).toMatchObject({ ok: false, problem: `bws ${otherVersion} is installed; this repo uses ${BWS_VERSION}` });
    expect(fake.calls.map((call) => call.args)).toEqual([['--version']]);
    expect(bitwardenTooling.fix.say).toContain(`BWS_VERSION=${BWS_VERSION}`);
  });

  it.each([['state_opt_out = 1\n'], ["state_opt_out = 'true'\n"], ['state_opt_out=true\n']])('reads %j as opted out', async (config) => {
    const status = await bitwardenTooling.check(probe({ code: 0, stdout: listed(1), stderr: '' }, config));
    expect(status.identity).not.toContain('warning');
  });

  it.each([[undefined], ['state_opt_out = false\n'], ['# state_opt_out = true\n']])('warns, still passing, when the config is %j', async (config) => {
    const status = await bitwardenTooling.check(probe({ code: 0, stdout: listed(1), stderr: '' }, config));
    expect(status.ok).toBe(true);
    expect(status.identity).toContain('warning: state_opt_out is not set');
  });

  it('fails without listing when the token is not set, naming its variable', async () => {
    const fake = probe({ code: 0, stdout: listed(1), stderr: '' }, undefined, { ...ENV, [TOOLING_PROJECT.tokenEnv]: undefined });
    expect(await bitwardenTooling.check(fake)).toMatchObject({ ok: false, problem: expect.stringContaining(`${TOOLING_PROJECT.tokenEnv} is not set`) });
    expect(fake.calls.map((call) => call.args)).toEqual([['--version']]);
  });

  it('fails with what bws said, the token masked', async () => {
    // bws 2.1.0's error layout: a bare Error line, then the indexed message
    const fake = probe({ code: 1, stdout: '', stderr: `Error:\n   0: token ${token} is not valid\n\nLocation:\n   crates/bws/src/main.rs:1\n` });
    const status = await bitwardenTooling.check(fake);
    expect(status).toMatchObject({ ok: false, problem: 'bws secret list exited 1: token <token> is not valid' });
  });

  it('fails when bws cannot start', async () => {
    const cannotStart: RunResult = { code: null, stdout: '', stderr: 'spawn bws ENOENT' };
    const status = await bitwardenTooling.check(probe(cannotStart, undefined, ENV, cannotStart));
    expect(status).toMatchObject({ ok: false, problem: 'bws --version did not finish: spawn bws ENOENT' });
  });
});
