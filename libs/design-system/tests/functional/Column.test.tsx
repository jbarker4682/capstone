import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import { Column, DesignSystemRoot, designSystems, isDesignSystemKey, type Theme } from '../../src/index.ts';

const options = Object.keys(designSystems).filter(isDesignSystemKey);
const themes: Theme[] = ['light', 'dark'];

describe.each(options.flatMap((system) => themes.map((theme) => ({ system, theme }))))(
  'Column ($system, $theme)',
  ({ system, theme }) => {
    test('lays out its children top to bottom with the gap of its space token', async () => {
      const screen = await render(
        <DesignSystemRoot system={system} theme={theme}>
          <Column gap="space.3">
            <p>First</p>
            <p>Second</p>
          </Column>
        </DesignSystemRoot>,
      );
      const first = screen.getByText('First').element();
      const column = first.parentElement;
      const root = first.closest('[data-ds]');
      if (!column || !root) throw new Error('Column did not render inside its root');
      expect(column.classList.contains('ds-column')).toBe(true);
      expect(screen.getByText('Second').element().parentElement).toBe(column);
      expect(getComputedStyle(column).flexDirection).toBe('column');
      expect(getComputedStyle(column).rowGap).toBe(getComputedStyle(root).getPropertyValue('--ds-space-3').trim());
      expect(await axe(screen.container)).toHaveNoViolations();
    });
  },
);
