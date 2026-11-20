import { Writable } from 'node:stream';
import type { Env } from '../config.ts';
import type { JobIo, JobResult } from '../job.ts';
import { createHandler, type HandlerDeps } from '../lambda-handler.ts';

interface Call {
  argv: readonly string[];
  env: Env;
}

interface SetupOptions {
  /** What the job writes to its streams. */
  readonly write?: (io: JobIo) => void;
  /** The folder the fake SSM read returns; undefined means no SSM prefix was set. */
  readonly secretsDir: string | undefined;
  /** The Lambda's environment; defaults to a prefix and an admin URL without a password. */
  readonly env?: Env;
}

const LAMBDA_ENV: Env = { SSM_PARAMETER_PREFIX: '/capstone/demo/secrets', ADMIN_DATABASE_URL: 'postgres://postgres@db:5432/postgres' };

function setup(result: JobResult, { write = () => {}, secretsDir, env = LAMBDA_ENV }: SetupOptions = { secretsDir: '/tmp/secrets' }) {
  const steps: string[] = [];
  const calls: Call[] = [];
  const logged: string[] = [];
  const deps: HandlerDeps = {
    materialize: () => {
      steps.push('materialize');
      return Promise.resolve(secretsDir);
    },
    run: (argv, env, io) => {
      steps.push('run');
      calls.push({ argv, env });
      write(io);
      return Promise.resolve(result);
    },
    folder: '/var/task',
    env,
    stderr: new Writable({
      write(chunk: Buffer | string, _encoding, done) {
        logged.push(String(chunk));
        done();
      },
    }),
  };
  return { handler: createHandler(deps), steps, calls, logged };
}

describe('the migration Lambda handler', () => {
  it.each([
    [{ command: 'secrets-init', tenant: 'demo' }, 'command must be one of'],
    [{ command: 'drop', tenant: 'demo' }, 'command must be one of'],
    [{ tenant: 'demo' }, 'command must be one of'],
    [{ command: 'migrate', tenant: 'Demo' }, 'tenant must be'],
    [{ command: 'migrate', tenant: '../x' }, 'tenant must be'],
    [{ command: 'migrate' }, 'tenant must be'],
    [null, 'command must be one of'],
  ])('refuses %j before any secret is read', async (event, message) => {
    const { handler, steps } = setup({ exitCode: 0 });
    await expect(handler(event)).rejects.toThrow(message);
    expect(steps).toEqual([]);
  });

  it('reads the secrets first, then runs the command with their folder and the event tenant', async () => {
    const { handler, steps, calls } = setup({ exitCode: 0, traceId: 'a'.repeat(32) });
    await handler({ command: 'install', tenant: 'demo' });
    expect(steps).toEqual(['materialize', 'run']);
    expect(calls).toEqual([
      {
        argv: ['install'],
        env: expect.objectContaining({ SECRETS_DIR: '/tmp/secrets', TENANT: 'demo', ADMIN_DATABASE_URL: 'postgres://postgres@db:5432/postgres' }),
      },
    ]);
  });

  it('accepts recreate, the owner-only command, and runs it as any other (#254)', async () => {
    const { handler, calls } = setup({ exitCode: 0 });
    await expect(handler({ command: 'recreate', tenant: 'demo' })).resolves.toMatchObject({ status: 'ok', command: 'recreate' });
    expect(calls.map(({ argv }) => argv)).toEqual([['recreate']]);
  });

  it('returns the job stdout lines and the trace id', async () => {
    const traceId = 'b'.repeat(32);
    const { handler } = setup({ exitCode: 0, traceId }, { secretsDir: '/tmp/secrets', write: (io) => {
      io.stdout.write('iam/0001_init.sql\n');
      io.stdout.write('fin/0001_init.sql\n');
    } });
    await expect(handler({ command: 'migrate', tenant: 'demo' })).resolves.toEqual({
      status: 'ok',
      command: 'migrate',
      tenant: 'demo',
      traceId,
      output: ['iam/0001_init.sql', 'fin/0001_init.sql'],
    });
  });

  it('throws the job error line on a failed run and keeps the log lines', async () => {
    const line = '{"level":"error","message":"failed","command":"seed","code":"42501"}';
    const { handler, logged } = setup({ exitCode: 1, traceId: 'c'.repeat(32) }, { secretsDir: '/tmp/secrets', write: (io) => {
      io.stderr.write('{"level":"info","message":"run"}\n');
      io.stderr.write(`${line}\n`);
    } });
    await expect(handler({ command: 'seed', tenant: 'demo' })).rejects.toThrow(`db-migrate seed failed (exit 1): ${line}`);
    expect(logged.join('')).toContain(line);
  });

  it('throws only the job error line, never a password from its environment', async () => {
    const env = { ...LAMBDA_ENV, ADMIN_DATABASE_URL: 'postgres://postgres:not-for-logs@db:5432/postgres' };
    const line = '{"level":"error","message":"failed","command":"install","error":"connection refused"}';
    const { handler } = setup({ exitCode: 1 }, { secretsDir: '/tmp/secrets', env, write: (io) => io.stderr.write(`${line}\n`) });
    const failure = await handler({ command: 'install', tenant: 'demo' }).catch((error: unknown) => error);
    expect(failure).toEqual(new Error(`db-migrate install failed (exit 1): ${line}`));
    expect(String(failure)).not.toContain('not-for-logs');
  });

  it('refuses to run without SSM secrets', async () => {
    const { handler, steps } = setup({ exitCode: 0 }, { secretsDir: undefined });
    await expect(handler({ command: 'migrate', tenant: 'demo' })).rejects.toThrow('SSM_PARAMETER_PREFIX is not set');
    expect(steps).toEqual(['materialize']);
  });
});
