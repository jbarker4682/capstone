import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import { Card, DesignSystemRoot, type Theme } from '../../src/index.ts';

describe.each<Theme>(['light', 'dark'])('Card (%s)', (theme) => {
  test('is a region named by its heading, at the requested level', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Card title="March spending" level={2} kicker="Summary" meta="Updated today">
          <p>Total 120.50</p>
        </Card>
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('article', { name: 'March spending' })).toBeVisible();
    await expect.element(screen.getByRole('heading', { level: 2, name: 'March spending' })).toBeVisible();
    await expect.element(screen.getByText('Summary')).toBeVisible();
    await expect.element(screen.getByText('Updated today')).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
