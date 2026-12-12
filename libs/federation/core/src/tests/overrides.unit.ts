import { applyOverrides, parseOverrides } from '../functions/overrides.ts';
import { parseRegistry } from '../functions/parse-registry.ts';

describe('parseOverrides', () => {
  it('reads repeatable query values on top of stored ones', () => {
    const stored = JSON.stringify({ chat: '/chat/1.0.0/', docs: '/docs/1.0.0/' });
    const { overrides, rejected } = parseOverrides('?mfe-override=chat=/chat/2.0.0/&mfe-override=new=https://x.example/n/', stored);
    expect(overrides).toEqual({ chat: '/chat/2.0.0/', docs: '/docs/1.0.0/', new: 'https://x.example/n/' });
    expect(rejected).toEqual([]);
  });

  it('rejects malformed values and ignores unreadable storage', () => {
    const { overrides, rejected } = parseOverrides('?mfe-override=chat&mfe-override==/a/&mfe-override=chat=/no-slash', '{bad');
    expect(overrides).toEqual({});
    expect(rejected).toEqual(['chat', '=/a/', 'chat=/no-slash']);
  });
});

describe('applyOverrides', () => {
  it('replaces only overridden locations and reports them', () => {
    const registry = parseRegistry({
      version: 1,
      entries: [
        { id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat/1.0.0/' },
        { id: 'docs', name: 'Docs', path: '/capstone/docs', location: '/docs/1.0.0/' },
      ],
    });
    const result = applyOverrides(registry, { chat: '/chat/2.0.0/', ghost: '/ghost/' });
    expect(result.applied).toEqual(['chat']);
    expect(result.registry.entries.map((e) => e.location)).toEqual(['/chat/2.0.0/', '/docs/1.0.0/']);
    expect(registry.entries[0]?.location).toBe('/chat/1.0.0/');
  });

  it('keeps the overridden entry\'s config', () => {
    const registry = parseRegistry({
      version: 1,
      entries: [{ id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat/1.0.0/', config: { apiUrl: '/api' } }],
    });
    expect(applyOverrides(registry, { chat: '/chat/2.0.0/' }).registry.entries[0]?.config).toEqual({ apiUrl: '/api' });
  });
});
