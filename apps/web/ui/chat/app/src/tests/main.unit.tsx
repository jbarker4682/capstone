import type { MountProps } from 'federation-core';
import { mount, unmount } from '../main.tsx';

const props: MountProps = {
  basePath: '/capstone/chat',
  path: '/capstone/chat',
  navigate: () => {},
  onError: () => {},
  config: {},
};

describe('chat-app', () => {
  it('mounts its page into the container and unmount empties it', async () => {
    const container = document.createElement('div');
    document.body.append(container);

    mount(container, props);
    await vi.waitFor(() => {
      expect(container.querySelector('h2')?.textContent).toBe("Chat");
    });

    unmount(container);
    expect(container.innerHTML).toBe('');
    container.remove();
  });
});
