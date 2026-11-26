import { Writable } from 'node:stream';
import type { Env } from 'runtime-agnostic-shared-config';
import type { JobIo, JobResult } from '../job.ts';
import { createHandler, type HandlerDeps } from '../lambda-handler.ts';

interface Call {
  argv: readonly string[];
  env: Env;
}

interface SetupOptions {
  /** What the job writes to its streams. */
  readonly write?: (io: JobIo) => void;
  /** The Lambda's environment; defaults to the secret source and an admin URL without a password. */
  readonly env?: Env;
}

const LAMBDA_ENV: Env = { SECRET_SOURCE: 'aws-secrets-manager', ADMIN_DATABASE_URL: 'postgres://postgres@db:5432/postgres' };

function setup(result: JobResult, { write = () => {}, env = LAMBDA_ENV }: SetupOptions = {}) {
  const steps: string[] = [];
  const calls: Call[] = [];
  const logged: string[] = [];
  const deps: HandlerDeps = {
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
  ])('refuses %j before the job runs, so no secret is read', async (event, message) => {
    const { handler, steps } = setup({ exitCode: 0 });
    await expect(handler(event)).rejects.toThrow(message);
    expect(steps).toEqual([]);
  });

  it('runs the command with the Lambda environment and the event tenant', async () => {
    const { handler, steps, calls } = setup({ exitCode: 0, traceId: 'a'.repeat(32) });
    await handler({ command: 'install', tenant: 'demo' });
    expect(steps).toEqual(['run']);
    expect(calls).toEqual([{ argv: ['install'], env: { ...LAMBDA_ENV, TENANT: 'demo' } }]);
  });

  it('accepts recreate, the owner-only command, and runs it as any other (#254)', async () => {
    const { handler, calls } = setup({ exitCode: 0 });
    await expect(handler({ command: 'recreate', tenant: 'demo' })).resolves.toMatchObject({ status: 'ok', command: 'recreate' });
    expect(calls.map(({ argv }) => argv)).toEqual([['recreate']]);
  });

  it('returns the job stdout lines and the trace id', async () => {
    const traceId = 'b'.repeat(32);
    const { handler } = setup({ exitCode: 0, traceId }, { write: (io) => {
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
    const { handler, logged } = setup({ exitCode: 1, traceId: 'c'.repeat(32) }, { write: (io) => {
      io.stderr.write('{"level":"info","message":"run"}\n');
      io.stderr.write(`${line}\n`);
    } });
    await expect(handler({ command: 'seed', tenant: 'demo' })).rejects.toThrow(`db-migrate seed failed (exit 1): ${line}`);
    expect(logged.join('')).toContain(line);
  });

  it('throws only the job error line, never a password from its environment', async () => {
    const env = { ...LAMBDA_ENV, ADMIN_DATABASE_URL: 'postgres://postgres:not-for-logs@db:5432/postgres' };
    const line = '{"level":"error","message":"failed","command":"install","error":"connection refused"}';
    const { handler } = setup({ exitCode: 1 }, { env, write: (io) => io.stderr.write(`${line}\n`) });
    const failure = await handler({ command: 'install', tenant: 'demo' }).catch((error: unknown) => error);
    expect(failure).toEqual(new Error(`db-migrate install failed (exit 1): ${line}`));
    expect(String(failure)).not.toContain('not-for-logs');
  });
});
