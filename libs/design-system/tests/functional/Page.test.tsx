import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, designSystems, isDesignSystemKey, Page } from '../../src/index.ts';

const options = Object.keys(designSystems).filter(isDesignSystemKey);

describe.each(options)('Page (%s)', (system) => {
  test('limits its width and pads its sides from tokens', async () => {
    const screen = await render(
      <DesignSystemRoot system={system}>
        <Page>
          <p>Content</p>
        </Page>
      </DesignSystemRoot>,
    );
    const content = screen.getByText('Content').element();
    const page = content.parentElement;
    const root = content.closest('[data-ds]');
    if (!page || !root) throw new Error('Page did not render inside its root');
    const style = getComputedStyle(page);
    expect(style.maxWidth).not.toBe('none');
    expect(style.paddingInlineStart).toBe(getComputedStyle(root).getPropertyValue('--ds-space-4').trim());
    expect(style.marginInlineStart).toBe(style.marginInlineEnd);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
