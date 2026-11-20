import { invokeMigrate, parseMigrateEvent, type InvokeReply, type MigrateEvent } from '../invoke-migrate.ts';

// One migration command on the deployed Lambda: its output on success, its error payload on failure (T024)
function invoker(reply: InvokeReply) {
  const events: MigrateEvent[] = [];
  return {
    events,
    invoke: (event: MigrateEvent) => {
      events.push(event);
      return Promise.resolve(reply);
    },
  };
}

describe('parseMigrateEvent', () => {
  it('accepts a known command and a tenant', () => {
    expect(parseMigrateEvent({ command: 'install', tenant: 'demo' })).toEqual({ command: 'install', tenant: 'demo' });
  });

  it("accepts recreate, the owner's pre-go-live reset of a tenant's database (#254)", () => {
    expect(parseMigrateEvent({ command: 'recreate', tenant: 'demo' })).toEqual({ command: 'recreate', tenant: 'demo' });
  });

  it.each([
    [{ command: 'secrets-init', tenant: 'demo' }],
    [{ command: 'drop', tenant: 'demo' }],
    [{ command: undefined, tenant: 'demo' }],
    [{ command: 'install', tenant: undefined }],
    [{ command: 'install', tenant: '' }],
  ])('refuses %j before anything is invoked', (input) => {
    expect(() => parseMigrateEvent(input)).toThrow(
      'invoke-migrate: --command must be one of bootstrap, migrate, install, seed, reset, recreate and --tenant must be set',
    );
  });
});

describe('invokeMigrate', () => {
  it("sends the event and returns the job's output and trace id", async () => {
    const body = { status: 'ok', command: 'seed', tenant: 'demo', traceId: 'a'.repeat(32), output: ['seeded 60'] };
    const { invoke, events } = invoker({ statusCode: 200, functionError: undefined, payload: JSON.stringify(body) });
    await expect(invokeMigrate(invoke, { command: 'seed', tenant: 'demo' })).resolves.toEqual({
      ok: true,
      lines: ['seeded 60', `seed ok, trace ${'a'.repeat(32)}`],
    });
    expect(events).toEqual([{ command: 'seed', tenant: 'demo' }]);
  });

  it('fails with the error payload on a function error', async () => {
    const payload = '{"errorType":"Error","errorMessage":"db-migrate install failed (exit 1): ..."}';
    const { invoke } = invoker({ statusCode: 200, functionError: 'Unhandled', payload });
    await expect(invokeMigrate(invoke, { command: 'install', tenant: 'demo' })).resolves.toEqual({
      ok: false,
      lines: [`install failed (status 200, Unhandled): ${payload}`],
    });
  });

  it('fails on a status other than 200', async () => {
    const { invoke } = invoker({ statusCode: 500, functionError: undefined, payload: '' });
    expect((await invokeMigrate(invoke, { command: 'install', tenant: 'demo' })).ok).toBe(false);
  });

  it('fails on a body that is not the handler response', async () => {
    const { invoke } = invoker({ statusCode: 200, functionError: undefined, payload: '{"status":"maybe"}' });
    await expect(invokeMigrate(invoke, { command: 'migrate', tenant: 'demo' })).resolves.toEqual({
      ok: false,
      lines: ['migrate returned an unexpected body: {"status":"maybe"}'],
    });
  });
});
