import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { Checkbox, DesignSystemRoot } from '../../src/index.ts';

describe.each(['light', 'dark'] as const)('Checkbox (%s)', (theme) => {
  test('toggles with Space and has no accessibility violations', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Checkbox>Subscribe</Checkbox>
        <Checkbox isIndeterminate>Select all</Checkbox>
      </DesignSystemRoot>,
    );
    const checkbox = screen.getByRole('checkbox', { name: 'Subscribe' });
    await userEvent.tab();
    await expect.element(checkbox).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect.element(checkbox).toBeChecked();
    expect(checkbox.element().closest('label')).toHaveTextContent('Subscribe');
    await expect.element(screen.getByRole('checkbox', { name: 'Select all' })).toBePartiallyChecked();
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
