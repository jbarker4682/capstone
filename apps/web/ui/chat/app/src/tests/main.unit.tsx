import type { MountProps } from 'federation-core';
import { apiUrlOf, mount, unmount } from '../main.tsx';

const props = (config: Readonly<Record<string, string>>, onError: MountProps['onError'] = () => {}, path = '/capstone/chat'): MountProps => ({
  basePath: '/capstone/chat',
  path,
  navigate: () => {},
  onError,
  config,
});

describe('chat-app', () => {
  it('mounts its page into the container and unmount empties it', async () => {
    const container = document.createElement('div');
    document.body.append(container);

    mount(container, props({ apiUrl: '/api/chat' }));
    await vi.waitFor(() => {
      // The page opens on its welcome, whose h1 greets by the time of day (the page's own greeting is internal to it)
      expect(container.querySelector('h1')?.textContent).toMatch(/^Good (morning|afternoon|evening)/);
    });

    unmount(container);
    expect(container.innerHTML).toBe('');
    container.remove();
  });

  it('passes the mount path on, so a conversation path opens that conversation', async () => {
    const id = '0a0b0c0d-0000-4000-8000-000000000001';
    const requested: string[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      requested.push(String(input));
      return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json' } });
    });
    const container = document.createElement('div');
    document.body.append(container);
    try {
      mount(container, props({ apiUrl: '/api/chat' }, undefined, `/capstone/chat/${id}`));
      await vi.waitFor(() => expect(requested).toContain(`/api/chat/conversations/${id}`));
    } finally {
      unmount(container);
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  it("hands the host's onUnauthorized to the page, which calls it when the chat API answers 401", async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } }));
    const onUnauthorized = vi.fn();
    const container = document.createElement('div');
    document.body.append(container);
    try {
      mount(container, { ...props({ apiUrl: '/api/chat' }), onUnauthorized });
      await vi.waitFor(() => expect(onUnauthorized).toHaveBeenCalled());
    } finally {
      unmount(container);
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  it('reports a missing or invalid apiUrl to the host and renders nothing', () => {
    const container = document.createElement('div');
    const onError = vi.fn();
    mount(container, props({}, onError));
    expect(onError).toHaveBeenCalledWith(new Error('chat-app: config.apiUrl must be a path or an http(s) URL'));
    expect(container.innerHTML).toBe('');
  });
});

describe('apiUrlOf', () => {
  it.each(['/api/chat', 'https://chat.example.com/api', 'http://127.0.0.1:4360'])('accepts %s', (apiUrl) => {
    expect(apiUrlOf({ apiUrl })).toBe(apiUrl);
  });

  it.each(['//evil.example.com/api', 'api/chat', 'ftp://example.com', 'javascript:alert(1)', ''])('refuses %s', (apiUrl) => {
    expect(apiUrlOf({ apiUrl })).toBeUndefined();
  });

  it('refuses a config without one', () => {
    expect(apiUrlOf({})).toBeUndefined();
  });
});
