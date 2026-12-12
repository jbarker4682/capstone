import { randomSource } from 'tools-test-isolated/generate';

import { isLocation } from '../functions/is-location.ts';
import { parseRegistry } from '../functions/parse-registry.ts';

const entry = (overrides: Record<string, unknown> = {}) => ({
  id: 'chat',
  name: 'Chat',
  path: '/capstone/chat',
  location: 'https://cdn.example/chat/1.0.0/',
  ...overrides,
});
const doc = (...entries: unknown[]) => ({ version: 1, entries });

describe('parseRegistry', () => {
  it('accepts a valid document and defaults shared libraries', () => {
    const registry = parseRegistry({ version: 1, shared: { react: '19.3.1' }, entries: [entry({ description: 'Talk' })] });
    expect(registry).toEqual({
      version: 1,
      shared: { react: '19.3.1' },
      entries: [{ ...entry(), description: 'Talk' }],
    });
    expect(parseRegistry(doc(entry({ location: '/chat/1.0.0/' }))).shared).toEqual({});
  });

  it('keeps an entry\'s config, and leaves it out when the entry has none', () => {
    const config = { apiUrl: '/api/chat', mode2: 'x' };
    expect(parseRegistry(doc(entry({ config }))).entries[0]?.config).toEqual(config);
    expect(parseRegistry(doc(entry({ config: {} }))).entries[0]?.config).toEqual({});
    expect(parseRegistry(doc(entry())).entries[0]).not.toHaveProperty('config');
  });

  it.each([null, [], { version: 2, entries: [] }, { version: 1 }, { version: 1, entries: [], extra: 1 }])(
    'rejects the top-level shape %j',
    (raw) => {
      expect(() => parseRegistry(raw)).toThrow('registry: expected { version: 1, entries: [...] }');
    },
  );

  it.each([
    [entry({ name: '' }), "registry: entry 'chat': name is required"],
    [entry({ location: undefined }), "registry: entry 'chat': location is required"],
    [{ name: 'x', path: '/capstone/x', location: '/x/' }, "registry: entry '#1': id is required"],
    [entry({ owner: 'me' }), "registry: entry 'chat': unknown field 'owner'"],
    [entry({ id: 'Chat' }), "registry: entry 'Chat': id must match [a-z0-9-]+"],
    [entry({ path: '/chat' }), "registry: entry 'chat': path '/chat' must look like /capstone/<segment>"],
    [entry({ path: '/capstone/Chat' }), "registry: entry 'chat': path '/capstone/Chat' must look like /capstone/<segment>"],
    [entry({ path: '/capstone/chat/' }), "registry: entry 'chat': path '/capstone/chat/' must look like /capstone/<segment>"],
    [entry({ location: 'https://cdn.example/chat' }), "registry: entry 'chat': location must be a URL ending in '/'"],
    [entry({ location: 'ftp://cdn.example/chat/' }), "registry: entry 'chat': location must be a URL ending in '/'"],
    [entry({ description: 3 }), "registry: entry 'chat': description must be text"],
    [entry({ config: 'apiUrl=/api' }), "registry: entry 'chat': config must be an object"],
    [entry({ config: ['/api'] }), "registry: entry 'chat': config must be an object"],
    [entry({ config: { 'api-url': '/api' } }), "registry: entry 'chat': config key 'api-url' must match [a-zA-Z][a-zA-Z0-9]*"],
    [entry({ config: { '1st': '/api' } }), "registry: entry 'chat': config key '1st' must match [a-zA-Z][a-zA-Z0-9]*"],
    [entry({ config: { retries: 3 } }), "registry: entry 'chat': config.retries must be text"],
    [
      entry({ config: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`key${i}`, 'x'])) }),
      "registry: entry 'chat': config has more than 20 keys",
    ],
  ])('rejects %j', (raw, message) => {
    expect(() => parseRegistry(doc(raw))).toThrow(message);
  });

  it('rejects duplicate ids and overlapping paths', () => {
    expect(() => parseRegistry(doc(entry(), entry({ path: '/capstone/other' })))).toThrow("registry: duplicate id 'chat'");
    expect(() => parseRegistry(doc(entry(), entry({ id: 'admin', path: '/capstone/chat/admin' })))).toThrow(
      "registry: entries 'chat' and 'admin' own overlapping paths",
    );
    expect(() => parseRegistry(doc(entry(), entry({ id: 'chats', path: '/capstone/chats' })))).not.toThrow();
  });
});

// federation-core checks only { kind, settings }: the settings belong to the option kind names, so any value passes
// through unread (critique R5-C16)
describe.each([1, 2, 3])('parseRegistry auth (seed %i)', (seed) => {
  const random = randomSource(seed);
  const kind = random.word(3, 10);
  const settings = Object.fromEntries(Array.from({ length: random.int(0, 4) }, () => [random.key(), random.pick([random.word(), random.int(0, 9), random.bool(), null])]));
  const withAuth = (value: unknown) => ({ ...doc(entry()), auth: value });
  const refusal = 'registry: auth must be { kind, settings }, kind matching [a-z0-9-]+';

  it('keeps kind and settings unchanged, settings may be absent, and leaves auth out when the document has none', () => {
    expect(parseRegistry(withAuth({ kind, settings })).auth).toEqual({ kind, settings });
    expect(parseRegistry(withAuth({ kind })).auth).toEqual({ kind });
    expect(parseRegistry(doc(entry()))).not.toHaveProperty('auth');
  });

  it.each([
    ['text', `${kind}=x`],
    ['a list', [{ kind, settings }]],
    ['no kind', { settings }],
    ['a kind that is not text', { kind: random.int(0, 9), settings }],
    ['a kind outside [a-z0-9-]+', { kind: kind.toUpperCase(), settings }],
    ['an unknown field', { kind, settings, [random.key()]: random.word() }],
  ])('refuses %s', (_case, raw) => {
    expect(() => parseRegistry(withAuth(raw))).toThrow(refusal);
  });
});

describe('isLocation', () => {
  it.each([
    ['https://cdn.example/a/1.0.0/', true],
    ['http://127.0.0.1:4350/a/1.0.0/', true],
    ['/a/1.0.0/', true],
    ['//cdn.example/a/', false],
    ['a/1.0.0/', false],
    ['https://cdn.example/a', false],
    ['javascript:alert(1)//', false],
  ])('%s → %s', (value, expected) => {
    expect(isLocation(value)).toBe(expected);
  });
});
