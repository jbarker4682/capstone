import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { Button, DesignSystemRoot, TextField, type Theme } from '../../src/index.ts';

// A theme is the set of token values on the root; read them there (custom properties are not animated)
function accentOf(element: Element): string {
  const root = element.closest('[data-ds]');
  if (!root) {throw new Error('element is not inside a DesignSystemRoot');}
  return getComputedStyle(root).getPropertyValue('--ds-theme-accent').trim();
}

test('two roots side by side keep their own theme', async () => {
  const screen = await render(
    <>
      <DesignSystemRoot theme="light">
        <Button>Light</Button>
      </DesignSystemRoot>
      <DesignSystemRoot theme="dark">
        <Button>Dark</Button>
      </DesignSystemRoot>
    </>,
  );
  const light = accentOf(screen.getByRole('button', { name: 'Light' }).element());
  const dark = accentOf(screen.getByRole('button', { name: 'Dark' }).element());
  expect(light).not.toBe('');
  expect(light).not.toBe(dark);
});

test('switching the theme updates tokens without remounting', async () => {
  const ui = (theme: Theme) => (
    <DesignSystemRoot theme={theme}>
      <TextField label="Name" />
    </DesignSystemRoot>
  );
  const screen = await render(ui('light'));
  const input = screen.getByRole('textbox', { name: 'Name' });
  await userEvent.click(input);
  await userEvent.keyboard('Ada');
  const before = accentOf(input.element());

  await screen.rerender(ui('dark'));
  await expect.element(input).toHaveValue('Ada');
  expect(accentOf(input.element())).not.toBe(before);
});

test('a root without a theme leaves the choice to the user preference', async () => {
  const screen = await render(
    <DesignSystemRoot>
      <Button>Auto</Button>
    </DesignSystemRoot>,
  );
  const root = screen.getByRole('button', { name: 'Auto' }).element().closest('[data-ds]');
  expect(root?.hasAttribute('data-ds-theme')).toBe(false);
});
