import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { finDomain } from 'platform-shared-fin-data';
import { iamDomain } from 'platform-shared-iam-data';
import { DB_MIGRATOR_BASE } from 'platform-shared-postgres';
import { runJob } from '../../src/job.ts';
import { loginPasswordFile } from '../../src/secrets.ts';
import { cleanUp, login, newTenant } from './installed-tenant.ts';

// SC-008 and FR-052 for the migration job (T055): a run with a wrong password logs neither password nor the database
// URL, and every line of its stderr carries the run's trace id (critique R6-C15).

const WRONG_PASSWORD = 'wrong-password-for-the-logging-test';

/** A stream that keeps what is written to it. */
function captured(): { stream: Writable; text: () => string } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: unknown, _encoding, done) {
      chunks.push(String(chunk));
      done();
    },
  });
  return { stream, text: () => chunks.join('') };
}

function field(line: unknown, key: string): unknown {
  return typeof line === 'object' && line !== null ? Reflect.get(line, key) : undefined;
}

const folders: string[] = [];

async function folder(prefix: string): Promise<string> {
  const made = await mkdtemp(join(tmpdir(), prefix));
  folders.push(made);
  return made;
}

let exitCode: number;
let stderr: string;
let stdout: string;
let url: string;
let realPassword: string;

beforeAll(async () => {
  const { tenant } = await newTenant();
  const migrator = login(tenant, DB_MIGRATOR_BASE);
  url = migrator.url;
  realPassword = await readFile(migrator.passwordFile, 'utf8');
  // The job's secrets layout, <SECRETS_DIR>/<tenant>/<base>_lgn, with the wrong password in the migrator's file
  const secretsDir = await folder('db-migrate-logging-secrets-');
  await mkdir(join(secretsDir, tenant.name), { mode: 0o700 });
  await writeFile(loginPasswordFile(secretsDir, tenant.name, DB_MIGRATOR_BASE), WRONG_PASSWORD, { mode: 0o600 });
  // What sits beside main.js in the build output: the version and each domain's migrations
  const build = await folder('db-migrate-logging-build-');
  await writeFile(join(build, 'package.json'), JSON.stringify({ version: '0.1.0' }));
  await mkdir(join(build, 'migrations'));
  await symlink(iamDomain.migrations, join(build, 'migrations', 'iam'));
  await symlink(finDomain.migrations, join(build, 'migrations', 'fin'));
  const out = captured();
  const err = captured();
  const env = { MIGRATOR_DATABASE_URL: url, TENANT: tenant.name, SECRETS_DIR: secretsDir, LOG_LEVEL: 'debug' };
  ({ exitCode } = await runJob(['migrate'], env, { folder: build, stdout: out.stream, stderr: err.stream }));
  stdout = out.text();
  stderr = err.text();
});

afterAll(async () => {
  await cleanUp();
  for (const made of folders) await rm(made, { recursive: true, force: true });
});

test('the run fails and prints nothing to stdout', () => {
  expect(exitCode).toBe(1);
  expect(stdout).toBe('');
});

test('stderr holds neither password nor the database URL', () => {
  expect(stderr.length).toBeGreaterThan(0);
  expect(stderr).not.toContain(WRONG_PASSWORD);
  expect(stderr).not.toContain(realPassword);
  expect(stderr).not.toContain(url);
});

test("every stderr line carries the run's trace id, and the failure is logged", () => {
  const lines: unknown[] = stderr
    .split('\n')
    .filter((line) => line !== '')
    .map((line): unknown => JSON.parse(line));
  const run = lines.find((line) => field(line, 'message') === 'run');
  const traceId = field(run, 'traceId');
  expect(traceId).toEqual(expect.stringMatching(/^[0-9a-f]{32}$/));
  expect(lines.map((line) => field(line, 'requestId'))).toEqual(lines.map(() => traceId));
  // 28P01 (invalid_password): the run failed on the wrong password, not on some other part of the setup
  expect(lines.filter((line) => field(line, 'level') === 'error').map((line) => [field(line, 'message'), field(line, 'code')])).toEqual([
    ['failed', '28P01'],
  ]);
});
