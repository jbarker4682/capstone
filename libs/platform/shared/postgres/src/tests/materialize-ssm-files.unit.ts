import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GetParametersCommandInput, GetParametersCommandOutput } from '@aws-sdk/client-ssm';
import { SsmSecretsError } from '../errors.ts';
import { materializeSsmFiles, SSM_SECRET_FILES, type SendParameters } from '../materialize-ssm-files.ts';
import { loginSuffix, roleBase } from '../role-names.ts';

const mode = (path: string): number => statSync(path).mode & 0o777;

// A fake SSM: answers the names it holds, and lists any other as invalid, as GetParameters does
function ssm(values: Readonly<Record<string, string>>) {
  return vi.fn<SendParameters>(async (input: GetParametersCommandInput): Promise<GetParametersCommandOutput> => {
    const names = input.Names ?? [];
    return {
      $metadata: {},
      Parameters: names.filter((name) => name in values).map((name) => ({ Name: name, Value: values[name] })),
      InvalidParameters: names.filter((name) => !(name in values)),
    };
  });
}

describe('materializeSsmFiles', () => {
  let dir: string;

  beforeEach(() => {
    dir = join(mkdtempSync(join(tmpdir(), 'ssm-files-')), 'secrets');
  });

  afterEach(() => {
    rmSync(join(dir, '..'), { recursive: true, force: true });
  });

  it('writes each named parameter to its file, 0600 in folders of 0700, with one decrypted GetParameters call', async () => {
    const login = loginSuffix(roleBase('chat', 'writer'));
    const parameters = [
      { name: `/capstone/demo/secrets/demo/${login}`, file: join(dir, 'demo', login), value: 'pw-1' },
      { name: '/capstone/demo/context/current', file: join(dir, 'context', 'current'), value: 'key-1' },
    ];
    const send = ssm(Object.fromEntries(parameters.map(({ name, value }) => [name, value])));
    const files = Object.fromEntries(parameters.map(({ name, file }) => [name, file]));
    await materializeSsmFiles({ env: { [SSM_SECRET_FILES]: JSON.stringify(files) }, secretsDir: dir, send });

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ Names: parameters.map(({ name }) => name), WithDecryption: true });
    for (const { file, value } of parameters) {
      expect(readFileSync(file, 'utf8')).toBe(`${value}\n`);
      expect(mode(file)).toBe(0o600);
      expect(mode(join(file, '..'))).toBe(0o700);
    }
  });

  it('does nothing when the setting is unset, so local runs keep their own files', async () => {
    const send = ssm({});
    await materializeSsmFiles({ env: {}, secretsDir: dir, send });
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses a path outside the secrets folder before reading SSM', async () => {
    const send = ssm({ '/p': 'value' });
    const run = materializeSsmFiles({ env: { [SSM_SECRET_FILES]: JSON.stringify({ '/p': join(dir, '..', 'escaped') }) }, secretsDir: dir, send });
    await expect(run).rejects.toThrow(SsmSecretsError);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses a name SSM reports as invalid, naming it and no value', async () => {
    const value = 'a-secret-value';
    const send = ssm({ '/known': value });
    const error = await materializeSsmFiles({
      env: { [SSM_SECRET_FILES]: JSON.stringify({ '/known': join(dir, 'known'), '/missing': join(dir, 'missing') }) },
      secretsDir: dir,
      send,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SsmSecretsError);
    expect(String(error)).toContain('/missing');
    expect(String(error)).not.toContain(value);
  });

  it('refuses a setting that is not a JSON object of paths', async () => {
    for (const raw of ['not json', '[]', '{"/p": 1}']) {
      await expect(materializeSsmFiles({ env: { [SSM_SECRET_FILES]: raw }, secretsDir: dir, send: ssm({}) })).rejects.toThrow(SsmSecretsError);
    }
  });
});
