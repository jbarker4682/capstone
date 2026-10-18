import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, RadioGroup } from '../../src/index.ts';

const options = [
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
];

describe.each(['light', 'dark'] as const)('RadioGroup (%s)', (theme) => {
  test('moves selection with arrow keys and has no violations', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <RadioGroup label="Contact" options={options} defaultValue="email" />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('radiogroup', { name: 'Contact' })).toBeVisible();
    await userEvent.tab();
    await expect.element(screen.getByRole('radio', { name: 'Email' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(screen.getByRole('radio', { name: 'Phone' })).toBeChecked();
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
