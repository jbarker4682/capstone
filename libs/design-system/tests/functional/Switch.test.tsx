import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, Switch } from '../../src/index.ts';

describe.each(['light', 'dark'] as const)('Switch (%s)', (theme) => {
  test('toggles with Space and has no violations', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Switch>Notifications</Switch>
      </DesignSystemRoot>,
    );
    const control = screen.getByRole('switch', { name: 'Notifications' });
    await userEvent.tab();
    await expect.element(control).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect.element(control).toBeChecked();
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
