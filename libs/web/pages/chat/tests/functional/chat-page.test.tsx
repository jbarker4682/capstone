import { DesignSystemRoot } from 'design-system';
import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import { ChatPage } from '../../src/index.ts';

test('the page renders in the design system with no accessibility violations', async () => {
  const screen = await render(
    <DesignSystemRoot>
      <ChatPage basePath="/capstone/chat" />
    </DesignSystemRoot>,
  );
  await expect.element(screen.getByRole('heading', { name: "Chat" })).toBeVisible();
  expect(await axe(screen.container)).toHaveNoViolations();
});
