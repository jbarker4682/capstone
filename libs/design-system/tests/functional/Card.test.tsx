import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import { Card, DesignSystemRoot, vars, type Theme } from '../../src/index.ts';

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

  test('stacks the controls in its body space.3 apart', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Card title="Settings">
          <div data-testid="first">First</div>
          <div data-testid="second">Second</div>
        </Card>
        <div data-testid="probe" style={{ height: vars['space.3'] }} />
      </DesignSystemRoot>,
    );
    const first = screen.getByTestId('first').element().getBoundingClientRect();
    const second = screen.getByTestId('second').element().getBoundingClientRect();
    expect(second.top - first.bottom).toBeCloseTo(screen.getByTestId('probe').element().getBoundingClientRect().height, 0);
  });
});
