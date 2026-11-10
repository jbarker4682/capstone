import { renderToStaticMarkup } from 'react-dom/server';
import { ChatPage } from '../ChatPage.tsx';

describe('ChatPage', () => {
  it('shows its heading and the base path', () => {
    const html = renderToStaticMarkup(<ChatPage basePath="/capstone/chat" />);
    expect(html).toContain(renderToStaticMarkup(<h2>{"Chat"}</h2>));
    expect(html).toContain('Base path: /capstone/chat');
  });
});
