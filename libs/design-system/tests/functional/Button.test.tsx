import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { Button, DesignSystemRoot } from '../../src/index.ts';

describe.each(['light', 'dark'] as const)('Button (%s)', (theme) => {
  test('is operable by keyboard and shows a focus ring', async () => {
    const onPress = vi.fn();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Button onPress={onPress}>Save</Button>
      </DesignSystemRoot>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    await userEvent.tab();
    await expect.element(button).toHaveFocus();
    expect(getComputedStyle(button.element()).outlineStyle).toBe('solid');
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  test('is styled from tokens and has no accessibility violations', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button isDisabled>Disabled</Button>
      </DesignSystemRoot>,
    );
    const primary = screen.getByRole('button', { name: 'Primary' }).element();
    expect(getComputedStyle(primary).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
