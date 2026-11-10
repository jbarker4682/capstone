import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, ProgressIndicator, type Theme } from '../../src/index.ts';

describe.each<Theme>(['light', 'dark'])('ProgressIndicator (%s)', (theme) => {
  test('is an indeterminate progress bar named by its visible label', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <ProgressIndicator label="Working on your answer" />
      </DesignSystemRoot>,
    );
    const bar = screen.getByRole('progressbar', { name: 'Working on your answer' });
    await expect.element(bar).toBeVisible();
    await expect.element(bar).not.toHaveAttribute('aria-valuenow');
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
