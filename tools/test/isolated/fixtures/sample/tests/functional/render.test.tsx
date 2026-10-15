import { render } from '../../../../src/react.ts';
import { Button } from '../../src/Button.tsx';

test('renders a labelled button in a real browser', async () => {
  const screen = await render(<Button label="Go" />);
  await expect.element(screen.getByRole('button', { name: 'Go' })).toBeVisible();
  expect(navigator.userAgent).toMatch(/Chrome/);
});
