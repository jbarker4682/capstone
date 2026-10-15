import { axe } from '../../../../src/index.ts';
import { render } from '../../../../src/react.ts';
import { Button } from '../../src/Button.tsx';
import { IconButton } from '../../src/IconButton.tsx';

test('labelled button has no violations', async () => {
  const screen = await render(<Button label="Save" />);
  expect(await axe(screen.container)).toHaveNoViolations();
});

test('unlabelled button reports button-name', async () => {
  const screen = await render(<IconButton />);
  const results = await axe(screen.container);
  expect(() => expect(results).toHaveNoViolations()).toThrow(/button-name/);
});
