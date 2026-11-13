import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { initSecrets, type InitSecretsDeps, type PutOutcome } from '../init-secrets.ts';

// init-secrets puts what the job's secrets-init writes, never a value in its output (contract AWS 1.3, T020)
const OPTIONS = { tenant: 'demo', prefix: '/capstone/demo/secrets' };
const LOGINS = ['audit_reader', 'fin_reader', 'fin_writer', 'migrator'];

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
    expect(recorded.puts).toEqual([
      { name: '/capstone/demo/secrets/admin', value: 'admin-password' },
      ...LOGINS.map((login) => ({ name: `/capstone/demo/secrets/demo/${login}`, value: `${login}-password` })),
    ]);
    expect(result).toEqual({ ok: true, lines: recorded.puts.map(({ name }) => `created ${name}`) });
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
    const denied = Object.assign(new Error('User is not authorized: value fin_writer-password'), { name: 'AccessDeniedException' });
    const { deps, recorded } = setup((name) => (name.endsWith('/fin_writer') ? denied : 'created'));
    const result = await initSecrets(deps, OPTIONS);
    expect(result).toEqual({
      ok: false,
      lines: [
        'created /capstone/demo/secrets/admin',
        'created /capstone/demo/secrets/demo/audit_reader',
        'created /capstone/demo/secrets/demo/fin_reader',
        'failed /capstone/demo/secrets/demo/fin_writer: AccessDeniedException',
      ],
    });
    expect(result.lines.join('\n')).not.toContain('password');
    expect(recorded.puts.map(({ name }) => name)).not.toContain('/capstone/demo/secrets/demo/migrator');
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
