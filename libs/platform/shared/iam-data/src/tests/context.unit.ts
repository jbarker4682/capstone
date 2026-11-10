import { createDatabase } from 'platform-shared-postgres';
import { RequestContextError, withDataContext, type RequestContext } from '../index.ts';

const VALID: RequestContext = {
  userId: '00000000-0000-4000-8000-000000000100',
  appId: 'platform-chat-app',
  appVersion: '1.2.3',
  traceId: '0af7651916cd43dd8448eb211c80319c',
  spanId: 'b7ad6b7169203331',
};

describe('withDataContext', () => {
  // Nothing listens on port 1, so reaching the database would fail with a connection error, not RequestContextError
  const db = createDatabase({ url: 'postgres://app@127.0.0.1:1/app', connectTimeoutMs: 1000 });

  afterAll(async () => {
    await db.close();
  });

  it.each<[keyof RequestContext, string]>([
    ['userId', 'not-a-uuid'],
    ['userId', '00000000-0000-4000-8000-00000000010A'],
    ['appId', 'Platform Chat'],
    ['appVersion', 'v1'],
    ['traceId', '0af7651916cd43dd'],
    ['traceId', '0AF7651916CD43DD8448EB211C80319C'],
    ['traceId', '00000000000000000000000000000000'],
    ['spanId', 'b7ad6b71'],
    ['spanId', '0000000000000000'],
  ])('refuses %s %j before connecting, naming the field and not the value', (field, value) => {
    const work = vi.fn(async () => undefined);
    let error: unknown;
    try {
      void withDataContext(db, { ...VALID, [field]: value }, work);
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(RequestContextError);
    expect(error).toMatchObject({ field });
    expect(String(error)).not.toContain(value);
    expect(work).not.toHaveBeenCalled();
  });
});
