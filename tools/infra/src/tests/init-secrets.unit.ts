import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTEXT_SECRET_BYTES, initSecrets, type InitSecretsDeps, type PutOutcome } from '../init-secrets.ts';
import { CONTEXT_SECRET_CURRENT, CONTEXT_SECRET_PREVIOUS } from '../names.ts';

// init-secrets puts what the job's secrets-init writes, then the context secret's two slots, never a value in its
// output (contract AWS 1.3, T020; Phase 7 plan P5 step 5)
const CONTEXT = [CONTEXT_SECRET_CURRENT, CONTEXT_SECRET_PREVIOUS];
const OPTIONS = { tenant: 'demo', prefix: '/capstone/demo/secrets', contextSecretNames: CONTEXT };
// The demo tenant's login suffixes, as the job names their files, in the sorted order init-secrets puts them (ADR 0070);
// typed out, since a tool project cannot import platform-shared-postgres's loginSuffix
const LOGINS = ['audit_rdr_lgn', 'db_mgrtr_lgn', 'fin_rdr_lgn', 'fin_wrtr_lgn'];

interface Recorded {
  folder: string | undefined;
  folderMode: number | undefined;
  puts: { name: string; value: string }[];
}

// Writes the files the job writes: admin, and one per login under the tenant's folder
function fakeJob(recorded: Recorded): InitSecretsDeps['runSecretsInit'] {
  return (secretsDir, tenant) => {
    recorded.folder = secretsDir;
    recorded.folderMode = statSync(secretsDir).mode & 0o777;
    writeFileSync(join(secretsDir, 'admin'), 'admin-password\n');
    mkdirSync(join(secretsDir, tenant));
    for (const login of LOGINS) writeFileSync(join(secretsDir, tenant, login), `${login}-password\n`);
    return Promise.resolve();
  };
}

function setup(put: (name: string) => PutOutcome | Error = () => 'created') {
  const recorded: Recorded = { folder: undefined, folderMode: undefined, puts: [] };
  const deps: InitSecretsDeps = {
    runSecretsInit: fakeJob(recorded),
    putParameter: (name, value) => {
      recorded.puts.push({ name, value });
      const outcome = put(name);
      return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome);
    },
  };
  return { deps, recorded };
}

describe('initSecrets', () => {
  it('puts every file the job wrote under the prefix, with its value', async () => {
    const { deps, recorded } = setup();
    const result = await initSecrets(deps, OPTIONS);
    const passwords = recorded.puts.slice(0, -CONTEXT.length);
    expect(passwords).toEqual([
      { name: '/capstone/demo/secrets/admin', value: 'admin-password' },
      ...LOGINS.map((login) => ({ name: `/capstone/demo/secrets/demo/${login}`, value: `${login}-password` })),
    ]);
    expect(result).toEqual({ ok: true, lines: recorded.puts.map(({ name }) => `created ${name}`) });
  });

  it('puts each context secret slot last, as random bytes in base64url, and never prints one', async () => {
    const { deps, recorded } = setup();
    const result = await initSecrets(deps, OPTIONS);
    const context = recorded.puts.slice(-CONTEXT.length);
    expect(context.map(({ name }) => name)).toEqual(CONTEXT);
    for (const { value } of context) {
      expect(value).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(Buffer.from(value, 'base64url')).toHaveLength(CONTEXT_SECRET_BYTES);
      expect(result.lines.join('\n')).not.toContain(value);
    }
    expect(new Set(context.map(({ value }) => value)).size).toBe(CONTEXT.length);
  });

  it('reports a parameter that already exists as kept', async () => {
    const { deps } = setup((name) => (name.endsWith('/admin') ? 'kept' : 'created'));
    expect((await initSecrets(deps, OPTIONS)).lines).toContain('kept /capstone/demo/secrets/admin');
  });

  it('runs the job in a new folder only it can read, and removes the folder', async () => {
    const { deps, recorded } = setup();
    await initSecrets(deps, OPTIONS);
    expect(recorded.folderMode).toBe(0o700);
    expect(recorded.folder !== undefined && existsSync(recorded.folder)).toBe(false);
  });

  it("stops at another error, naming only the error's kind, and removes the folder", async () => {
    // An AWS message that repeats the value must not reach the result
    const denied = Object.assign(new Error('User is not authorized: value fin_rdr_lgn-password'), { name: 'AccessDeniedException' });
    const { deps, recorded } = setup((name) => (name.endsWith('/fin_rdr_lgn') ? denied : 'created'));
    const result = await initSecrets(deps, OPTIONS);
    expect(result).toEqual({
      ok: false,
      lines: [
        'created /capstone/demo/secrets/admin',
        'created /capstone/demo/secrets/demo/audit_rdr_lgn',
        'created /capstone/demo/secrets/demo/db_mgrtr_lgn',
        'failed /capstone/demo/secrets/demo/fin_rdr_lgn: AccessDeniedException',
      ],
    });
    expect(result.lines.join('\n')).not.toContain('password');
    expect(recorded.puts.map(({ name }) => name)).not.toContain('/capstone/demo/secrets/demo/fin_wrtr_lgn');
    expect(recorded.folder !== undefined && existsSync(recorded.folder)).toBe(false);
  });

  it('removes the folder when the job fails', async () => {
    const { deps, recorded } = setup();
    const failing: InitSecretsDeps = {
      ...deps,
      runSecretsInit: async (dir, tenant) => {
        await deps.runSecretsInit(dir, tenant);
        throw new Error('secrets-init failed');
      },
    };
    await expect(initSecrets(failing, OPTIONS)).rejects.toThrow('secrets-init failed');
    expect(recorded.folder !== undefined && existsSync(recorded.folder)).toBe(false);
  });

  it('fails when the job wrote nothing', async () => {
    const deps: InitSecretsDeps = { runSecretsInit: () => Promise.resolve(), putParameter: () => Promise.resolve('created') };
    await expect(initSecrets(deps, OPTIONS)).rejects.toThrow('secrets-init --tenant demo wrote no file');
  });
});
