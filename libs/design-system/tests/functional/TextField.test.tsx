import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, TextField } from '../../src/index.ts';

describe.each(['light', 'dark'] as const)('TextField (%s)', (theme) => {
  test('links label and description, and accepts typing', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <TextField label="Email" description="We never share it" />
      </DesignSystemRoot>,
    );
    const input = screen.getByRole('textbox', { name: 'Email' });
    await expect.element(input).toHaveAccessibleDescription('We never share it');
    await userEvent.tab();
    await expect.element(input).toHaveFocus();
    await userEvent.keyboard('ada@example.com');
    await expect.element(input).toHaveValue('ada@example.com');
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('announces the invalid state with its message', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <TextField label="Email" isInvalid errorMessage="Enter an email address" />
      </DesignSystemRoot>,
    );
    const input = screen.getByRole('textbox', { name: 'Email' });
    await expect.element(input).toHaveAttribute('aria-invalid', 'true');
    await expect.element(input).toHaveAccessibleDescription('Enter an email address');
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
