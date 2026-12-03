import { Writable } from 'node:stream';
import type { Env } from 'runtime-agnostic-shared-config';
import type { UrlKey } from '../config.ts';
import { COMMANDS, commandsUsing, JOB_COMMANDS } from '../job-commands.ts';
import type { JobIo, JobResult } from '../job.ts';
import { createHandler, type HandlerDeps } from '../lambda-handler.ts';

interface Call {
  argv: readonly string[];
  env: Env;
}

interface SetupOptions {
  /** What the job writes to its streams. */
  readonly write?: (io: JobIo) => void;
  /** The Lambda's environment; defaults to the secret source and the function's URL without a password. */
  readonly env?: Env;
}

// Each function's environment as the demo stack sets it: the admin function holds the admin URL, the routine one a
// base URL with no login (ADR 0098)
const LAMBDA_ENVS: Readonly<Record<UrlKey, Env>> = {
  adminUrl: { SECRET_SOURCE: 'aws-secrets-manager', ADMIN_DATABASE_URL: 'postgres://postgres@db:5432/postgres' },
  databaseUrl: { SECRET_SOURCE: 'aws-secrets-manager', DATABASE_URL: 'postgres://db:5432/demo' },
};

// The URLs the registry's commands read: one Lambda function each
const USES = [...new Set(COMMANDS.map((command) => JOB_COMMANDS[command].uses))];

function setup(uses: UrlKey, result: JobResult, { write = () => {}, env = LAMBDA_ENVS[uses] }: SetupOptions = {}) {
  const steps: string[] = [];
  const calls: Call[] = [];
  const logged: string[] = [];
  const deps: HandlerDeps = {
    uses,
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

describe('the migration Lambda handlers', () => {
  describe.each(USES)('the function for %s', (uses) => {
    it.each([
      [{ command: 'secrets-init', tenant: 'demo' }, 'command must be one of'],
      [{ command: 'drop', tenant: 'demo' }, 'command must be one of'],
      [{ tenant: 'demo' }, 'command must be one of'],
      [{ command: commandsUsing(uses)[0], tenant: 'Demo' }, 'tenant must be'],
      [{ command: commandsUsing(uses)[0], tenant: '../x' }, 'tenant must be'],
      [{ command: commandsUsing(uses)[0] }, 'tenant must be'],
      [null, 'command must be one of'],
    ])('refuses %j before the job runs, so no secret is read', async (event, message) => {
      const { handler, steps } = setup(uses, { exitCode: 0 });
      await expect(handler(event)).rejects.toThrow(message);
      expect(steps).toEqual([]);
    });

    it('refuses every command that reads the other URL before the job runs, naming only its own (ADR 0098)', async () => {
      const others = COMMANDS.filter((command) => JOB_COMMANDS[command].uses !== uses);
      expect(others).not.toEqual([]);
      for (const command of others) {
        const { handler, steps } = setup(uses, { exitCode: 0 });
        await expect(handler({ command, tenant: 'demo' })).rejects.toThrow(`command must be one of ${commandsUsing(uses).join(', ')}`);
        expect(steps).toEqual([]);
      }
    });

    it('runs every command that reads its URL with its environment and the event tenant', async () => {
      for (const command of commandsUsing(uses)) {
        const { handler, calls } = setup(uses, { exitCode: 0 });
        await expect(handler({ command, tenant: 'demo' })).resolves.toMatchObject({ status: 'ok', command });
        expect(calls).toEqual([{ argv: [command], env: { ...LAMBDA_ENVS[uses], TENANT: 'demo' } }]);
      }
    });
  });

  it('returns the job stdout lines and the trace id', async () => {
    const traceId = 'b'.repeat(32);
    const { handler } = setup('databaseUrl', { exitCode: 0, traceId }, { write: (io) => {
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
    const { handler, logged } = setup('databaseUrl', { exitCode: 1, traceId: 'c'.repeat(32) }, { write: (io) => {
      io.stderr.write('{"level":"info","message":"run"}\n');
      io.stderr.write(`${line}\n`);
    } });
    await expect(handler({ command: 'seed', tenant: 'demo' })).rejects.toThrow(`db-migrate seed failed (exit 1): ${line}`);
    expect(logged.join('')).toContain(line);
  });

  it('throws only the job error line, never a password from its environment', async () => {
    const env = { ...LAMBDA_ENVS.adminUrl, ADMIN_DATABASE_URL: 'postgres://postgres:not-for-logs@db:5432/postgres' };
    const line = '{"level":"error","message":"failed","command":"install","error":"connection refused"}';
    const { handler } = setup('adminUrl', { exitCode: 1 }, { env, write: (io) => io.stderr.write(`${line}\n`) });
    const failure = await handler({ command: 'install', tenant: 'demo' }).catch((error: unknown) => error);
    expect(failure).toEqual(new Error(`db-migrate install failed (exit 1): ${line}`));
    expect(String(failure)).not.toContain('not-for-logs');
  });
});
