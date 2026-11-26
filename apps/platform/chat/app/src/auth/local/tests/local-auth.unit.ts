import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { createLogger } from 'platform-shared-logging';
import type { Queryable } from 'platform-shared-postgres';
import { captureLogLines } from 'tools-observability';
import { createLocalAuth, LOCAL_OWNER_LOGIN, localAuth, OWNER_ID } from '../local-auth.ts';

const inputs = { people: (): Promise<Queryable> => Promise.reject(new Error('no lookup here')), logger: createLogger({ name: 'test', level: 'error', stream: captureLogLines().stream }) };

describe('the local option', () => {
  it.each(['Not A Login', '1starts.with.digit', 'x', 'UPPER.case'])(`refuses the start with ${OWNER_ID.name}=%s`, (owner) => {
    expect(localAuth.read({ [OWNER_ID.name]: owner })).toEqual({ ok: false, errors: [expect.stringContaining(`${OWNER_ID.name} must be`)] });
  });

  it(`starts with no ${OWNER_ID.name}, acting as its default login`, () => {
    expect(localAuth.read({})).toEqual({ ok: true, build: expect.any(Function) });
  });

  it('has no routes, so the session routes answer 404', () => {
    expect(createLocalAuth({ login: LOCAL_OWNER_LOGIN }, inputs).routes).toEqual([]);
  });

  it('answers unavailable, not unauthorized, when the lookup fails', async () => {
    const login = LOCAL_OWNER_LOGIN;

    await expect(createLocalAuth({ login }, inputs).resolve(new IncomingMessage(new Socket()))).resolves.toEqual({
      ok: false,
      refusal: { error: 'unavailable', reason: 'lookup_failed', login },
    });
  });
});
