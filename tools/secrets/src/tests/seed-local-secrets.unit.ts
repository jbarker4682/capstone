import { randomBytes } from 'node:crypto';
import { GENERATED_LOCAL_SECRETS, newSecretValue, SEED_TOKEN_ENV, SEED_USAGE, seedLocalSecrets, seedProject, TYPED_LOCAL_SECRETS } from '../seed-local-secrets.ts';
import { LOCAL_PROJECT, type BitwardenProject } from '../tool-secrets.ts';
import { fakeBws, generated } from './fake-bws.unit.ts';

const project: BitwardenProject = { projectIdEnv: generated('PROJECT_ID'), tokenEnv: generated('TOKEN') };
const projectId = randomBytes(16).toString('hex');
const token = randomBytes(24).toString('base64url');
const env = { [project.projectIdEnv]: projectId, [project.tokenEnv]: token, PATH: '/usr/bin' };

// bws 2.1.0's error layout around this message (tool-secrets.unit.ts has the full one)
const REFUSED = 'permission denied';

function seeded(existing: readonly string[], failOn?: string) {
  const bws = fakeBws(
    existing.map((key) => ({ key, value: newSecretValue() })),
    (args) => (args[2] === failOn ? { code: 1, stdout: '', stderr: `Error:\n   0: ${REFUSED}\n\nLocation:\n   crates/bws/src/main.rs:1\n` } : { code: 0, stdout: '', stderr: '' }),
  );
  const values: string[] = [];
  const newValue = () => {
    const value = newSecretValue();
    values.push(value);
    return value;
  };
  const lines: string[] = [];
  return { bws, values, lines, run: () => seedLocalSecrets(project, { env, run: bws.run, newValue, out: (line) => lines.push(line) }) };
}

describe('seedLocalSecrets', () => {
  it('creates each generated secret the project lacks, in the project, and keeps the ones it holds', async () => {
    const [kept, ...missing] = GENERATED_LOCAL_SECRETS;
    const t = seeded(kept === undefined ? [] : [kept]);
    expect(await t.run()).toBe(0);
    const creates = t.bws.calls.filter(({ args }) => args[1] === 'create').map(({ args }) => args);
    expect(creates.map((args) => args[2])).toEqual(missing);
    for (const args of creates) {
      expect(args[4]).toBe(projectId);
      expect(args.slice(-2)).toEqual(['--output', 'none']);
    }
    expect(creates.map((args) => args[3])).toEqual(t.values);
    expect(t.lines).toEqual([`kept ${kept}`, ...missing.map((key) => `created ${key}`), ...TYPED_LOCAL_SECRETS.map((key) => expect.stringContaining(`missing ${key}`))]);
  });

  it('changes nothing when every secret is there, and prints no value', async () => {
    const t = seeded([...GENERATED_LOCAL_SECRETS, ...TYPED_LOCAL_SECRETS]);
    expect(await t.run()).toBe(0);
    expect(t.bws.calls.map(({ args }) => args[1])).toEqual(['list']);
    expect(t.lines).toEqual([...GENERATED_LOCAL_SECRETS, ...TYPED_LOCAL_SECRETS].map((key) => `kept ${key}`));
  });

  it('counts a create bws refuses, goes on with the others, and masks the token', async () => {
    const failOn = GENERATED_LOCAL_SECRETS[1];
    const t = seeded([], failOn);
    expect(await t.run()).toBe(1);
    expect(t.lines).toContain(`failed ${failOn}: bws secret create exited 1: ${REFUSED}`);
    expect(t.lines.filter((line) => line.startsWith('created '))).toHaveLength(GENERATED_LOCAL_SECRETS.length - 1);
    expect(t.lines.join('\n')).not.toContain(token);
  });
});

describe('newSecretValue', () => {
  it('is 32 random bytes as hex, never starting with a dash', () => {
    const values = Array.from({ length: 20 }, newSecretValue);
    for (const value of values) {expect(value).toMatch(/^[0-9a-f]{64}$/);}
    expect(new Set(values).size).toBe(values.length);
  });
});

describe('seedProject', () => {
  it('uses the local project with the seeding token, never the services\' read-only one, or the token --token-env names', () => {
    expect(seedProject([])).toEqual({ ...LOCAL_PROJECT, tokenEnv: SEED_TOKEN_ENV });
    expect(SEED_TOKEN_ENV).not.toBe(LOCAL_PROJECT.tokenEnv);
    const tokenEnv = generated('SEED_TOKEN');
    expect(seedProject(['--token-env', tokenEnv])).toEqual({ ...LOCAL_PROJECT, tokenEnv });
  });

  it.each([[['--token-env', 'lower']], [['--token', 'x']], [['extra']]])('refuses %j with the usage, echoing no argument', (argv) => {
    let message = '';
    try {
      seedProject(argv);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain(SEED_USAGE);
    expect(message).not.toContain('extra');
  });
});
