import { createDatabase } from '../database.ts';
import { withSettings } from '../settings.ts';

describe('withSettings', () => {
  // Nothing listens on port 1, so reaching the database would fail with a connection error, not a TypeError
  const db = createDatabase({ url: 'postgres://app@127.0.0.1:1/app', connectTimeoutMs: 1000 });

  afterAll(async () => {
    await db.close();
  });

  it.each(['user_id', 'ctx.User', 'ctx.user-id', "ctx.x'; DROP TABLE t; --", 'other.user_id'])(
    'refuses the setting name %j before connecting',
    (name) => {
      expect(() => withSettings(db, { [name]: 'value' }, async () => undefined)).toThrow(TypeError);
    },
  );
});
