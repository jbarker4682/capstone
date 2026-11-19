import { createDatabase } from 'platform-shared-postgres';
import { generate } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { generatedNames, SEEDS } from '../../tests/functional/support/generated-domain.ts';
import { RequestContextError, withDataContext, type RequestContext } from '../index.ts';

describe.each(SEEDS)('withDataContext, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;
  const hex = (length: number) => Array.from({ length }, () => random.pick([...'123456789abcdef'])).join('');
  const userId = z.uuid().parse(generate(z.uuid(), { seed })).toLowerCase();
  const valid: RequestContext = {
    userId,
    appId: `${names.word()}-${names.word()}`,
    appVersion: `${random.int(0, 9)}.${random.int(0, 9)}.${random.int(0, 9)}`,
    traceId: hex(32),
    spanId: hex(16),
  };
  // Nothing listens on port 1, so reaching the database would fail with a connection error, not RequestContextError
  const db = createDatabase({ url: 'postgres://app@127.0.0.1:1/app', connectTimeoutMs: 1000 });

  afterAll(async () => {
    await db.close();
  });

  const capitalized = (word: string) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`;
  it.each<[keyof RequestContext, string]>([
    ['userId', names.word()],
    ['userId', `${userId.slice(0, -1)}A`],
    ['appId', `${capitalized(names.word())} ${capitalized(names.word())}`],
    ['appVersion', `v${random.int(1, 9)}`],
    ['traceId', hex(16)],
    ['traceId', hex(32).toUpperCase().replace(/^[0-9]/, 'A')],
    ['traceId', '0'.repeat(32)],
    ['spanId', hex(8)],
    ['spanId', '0'.repeat(16)],
    ['timeZone', `${capitalized(names.word())}/${capitalized(names.word())}`],
    // Intl takes an offset, but it is not a zone name
    ['timeZone', `+0${random.int(1, 9)}:00`],
  ])('refuses %s %j before connecting, naming the field and not the value', (field, value) => {
    const work = vi.fn(async () => undefined);
    let error: unknown;
    try {
      void withDataContext(db, { ...valid, [field]: value }, work);
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(RequestContextError);
    expect(error).toMatchObject({ field });
    expect(String(error)).not.toContain(value);
    expect(work).not.toHaveBeenCalled();
  });
});
