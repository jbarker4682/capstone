import { parseRegistry } from '../functions/parse-registry.ts';
import { resolve } from '../functions/resolve.ts';

const registry = parseRegistry({
  version: 1,
  entries: [
    { id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat/1.0.0/' },
    { id: 'docs', name: 'Docs', path: '/capstone/help/docs', location: '/docs/1.0.0/' },
  ],
});
const chat = registry.entries[0];

describe('resolve', () => {
  it.each(['/capstone', '/capstone/'])('%s is home', (path) => {
    expect(resolve(registry, path)).toEqual({ routeType: 'home' });
  });

  it('gives a remote its path and everything below it', () => {
    expect(resolve(registry, '/capstone/chat')).toEqual({
      basePath: '/capstone/chat',
      path: '/capstone/chat',
      remote: chat,
      routeType: 'remote',
    });
    expect(resolve(registry, '/capstone/chat/')).toMatchObject({ routeType: 'remote', path: '/capstone/chat' });
    expect(resolve(registry, '/capstone/chat/threads/42')).toMatchObject({ routeType: 'remote', path: '/capstone/chat/threads/42' });
    expect(resolve(registry, '/capstone/help/docs/a')).toMatchObject({ routeType: 'remote', basePath: '/capstone/help/docs' });
  });

  it.each(['/capstone/chats', '/capstone/Chat', '/capstone/help', '/elsewhere'])('%s is not found', (path) => {
    expect(resolve(registry, path)).toEqual({ routeType: 'notFound', path });
  });
});
