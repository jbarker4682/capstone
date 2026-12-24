import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, designSystems, isDesignSystemKey, Stack, type Theme } from '../../src/index.ts';

const options = Object.keys(designSystems).filter(isDesignSystemKey);
const themes: Theme[] = ['light', 'dark'];

describe.each(options.flatMap((system) => themes.map((theme) => ({ system, theme }))))(
  'Stack ($system, $theme)',
  ({ system, theme }) => {
    test('stacks its children with the gap of its space token', async () => {
      const screen = await render(
        <DesignSystemRoot system={system} theme={theme}>
          <Stack gap="space.2">
            <p>First</p>
            <p>Second</p>
          </Stack>
        </DesignSystemRoot>,
      );
      const first = screen.getByText('First').element();
      const stack = first.parentElement;
      const root = first.closest('[data-ds]');
      if (!stack || !root) {throw new Error('Stack did not render inside its root');}
      expect(getComputedStyle(stack).flexDirection).toBe('column');
      expect(getComputedStyle(stack).rowGap).toBe(getComputedStyle(root).getPropertyValue('--ds-space-2').trim());
      expect(await axe(screen.container)).toHaveNoViolations();
    });
  },
);
