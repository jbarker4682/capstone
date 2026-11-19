import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GetParametersByPathCommandInput, GetParametersByPathCommandOutput } from '@aws-sdk/client-ssm';
import { SsmSecretsError } from '../errors.ts';
import { materializeSsmSecrets, type SendPage } from '../materialize-ssm-secrets.ts';
import { DB_MIGRATOR_BASE, loginSuffix, roleBase } from '../role-names.ts';

const PREFIX = '/capstone/demo/secrets';
const MIGRATOR = loginSuffix(DB_MIGRATOR_BASE);
const WRITER = loginSuffix(roleBase('fin', 'writer'));

function pagesOf(...pages: GetParametersByPathCommandOutput[]) {
  return vi.fn<SendPage>(async (input: GetParametersByPathCommandInput) => {
    const index = input.NextToken === undefined ? 0 : Number(input.NextToken);
    const page = pages[index];
    if (page === undefined) throw new Error(`no page ${index}`);
    return page;
  });
}

const page = (parameters: { Name: string; Value: string }[], next?: string): GetParametersByPathCommandOutput => ({
  $metadata: {},
  Parameters: parameters,
  ...(next === undefined ? {} : { NextToken: next }),
});

function mode(path: string): number {
  return statSync(path).mode & 0o777;
}

describe('materializeSsmSecrets', () => {
  let dir: string;

  beforeEach(() => {
    dir = join(mkdtempSync(join(tmpdir(), 'ssm-secrets-')), 'secrets');
  });

  afterEach(() => {
    rmSync(join(dir, '..'), { recursive: true, force: true });
  });

  it('writes each password under the prefix as a file, across pages, and returns the folder', async () => {
    const send = pagesOf(
      page([{ Name: `${PREFIX}/admin`, Value: 'admin-pw' }], '1'),
      page([
        { Name: `${PREFIX}/demo/${MIGRATOR}`, Value: 'migrator-pw' },
        { Name: `${PREFIX}/demo/${WRITER}`, Value: 'writer-pw' },
      ]),
    );

    const result = await materializeSsmSecrets({ prefix: PREFIX, secretsDir: dir, send });

    expect(result).toBe(dir);
    expect(send).toHaveBeenCalledWith({ Path: PREFIX, Recursive: true, WithDecryption: true });
    expect(send).toHaveBeenCalledWith({ Path: PREFIX, Recursive: true, WithDecryption: true, NextToken: '1' });
    expect(readFileSync(join(dir, 'admin'), 'utf8')).toBe('admin-pw\n');
    expect(readFileSync(join(dir, 'demo', MIGRATOR), 'utf8')).toBe('migrator-pw\n');
    expect(readFileSync(join(dir, 'demo', WRITER), 'utf8')).toBe('writer-pw\n');
    expect(mode(dir)).toBe(0o700);
    expect(mode(join(dir, 'demo'))).toBe(0o700);
    expect(mode(join(dir, 'admin'))).toBe(0o600);
    expect(mode(join(dir, 'demo', MIGRATOR))).toBe(0o600);
  });

  it('overwrites a file left by an earlier run', async () => {
    await materializeSsmSecrets({ prefix: PREFIX, secretsDir: dir, send: pagesOf(page([{ Name: `${PREFIX}/admin`, Value: 'old' }])) });
    await materializeSsmSecrets({ prefix: PREFIX, secretsDir: dir, send: pagesOf(page([{ Name: `${PREFIX}/admin`, Value: 'new' }])) });

    expect(readFileSync(join(dir, 'admin'), 'utf8')).toBe('new\n');
  });

  it('takes the prefix from SSM_PARAMETER_PREFIX and does nothing when it is unset or empty', async () => {
    const send = pagesOf(page([{ Name: `${PREFIX}/admin`, Value: 'pw' }]));

    expect(await materializeSsmSecrets({ env: {}, secretsDir: dir, send })).toBeUndefined();
    expect(await materializeSsmSecrets({ env: { SSM_PARAMETER_PREFIX: '' }, secretsDir: dir, send })).toBeUndefined();
    expect(send).not.toHaveBeenCalled();

    expect(await materializeSsmSecrets({ env: { SSM_PARAMETER_PREFIX: `${PREFIX}/` }, secretsDir: dir, send })).toBe(dir);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ Path: PREFIX }));
  });

  it.each([
    `${PREFIX}/../escape`,
    `${PREFIX}/demo/BAD`,
    `${PREFIX}/demo/a/b`,
    `${PREFIX}/pg/${MIGRATOR}`,
    `${PREFIX}/demo_x/${MIGRATOR}`,
    '/elsewhere/admin',
  ])(
    'refuses %s, naming the parameter but never its value',
    async (name) => {
      const send = pagesOf(page([{ Name: name, Value: 'the-secret-value' }]));

      const failure = materializeSsmSecrets({ prefix: PREFIX, secretsDir: dir, send });

      await expect(failure).rejects.toThrow(SsmSecretsError);
      await expect(failure).rejects.toThrow(name);
      await expect(failure).rejects.not.toThrow('the-secret-value');
    },
  );

  it('reports an SSM failure by its error name only', async () => {
    const send = vi.fn<SendPage>(async () => {
      throw Object.assign(new Error('User is not authorized; value the-secret-value'), { name: 'AccessDeniedException' });
    });

    const failure = materializeSsmSecrets({ prefix: PREFIX, secretsDir: dir, send });

    await expect(failure).rejects.toThrow(`reading ${PREFIX} from SSM failed: AccessDeniedException`);
    await expect(failure).rejects.not.toThrow('the-secret-value');
  });
});
