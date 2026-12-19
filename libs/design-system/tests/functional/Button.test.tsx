import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { Button, DesignSystemRoot, designSystems, isDesignSystemKey, PlusIcon, vars } from '../../src/index.ts';

// The smallest target every control keeps (WCAG 2.5.5)
const TARGET = 44;
const options = Object.keys(designSystems).filter(isDesignSystemKey);
// Generated labels: the layout holds for any text
const word = () => crypto.randomUUID().slice(0, 8);
const middle = (box: DOMRect) => box.top + box.height / 2;

describe.each(['light', 'dark'] as const)('Button (%s)', (theme) => {
  test('is operable by keyboard and shows a focus ring', async () => {
    const onPress = vi.fn();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Button onPress={onPress}>Save</Button>
      </DesignSystemRoot>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    await userEvent.tab();
    await expect.element(button).toHaveFocus();
    expect(getComputedStyle(button.element()).outlineStyle).toBe('solid');
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  test('is styled from tokens and has no accessibility violations', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button isDisabled>Disabled</Button>
      </DesignSystemRoot>,
    );
    const primary = screen.getByRole('button', { name: 'Primary' }).element();
    expect(getComputedStyle(primary).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

describe.each(options)('Button layout (%s)', (system) => {
  test('centres an icon with its text, space.2 apart, and is at least 44px tall', async () => {
    const label = word();
    const screen = await render(
      <DesignSystemRoot system={system}>
        <Button>
          <PlusIcon />
          {label}
        </Button>
        <div data-testid="gap" style={{ width: vars['space.2'] }} />
      </DesignSystemRoot>,
    );
    const button = screen.getByRole('button', { name: label }).element();
    const icon = button.querySelector('svg');
    const text = [...button.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
    if (!icon || !text) {throw new Error('the button did not render its icon and text');}
    // The text has no element of its own, so a range over it gives its box
    const range = document.createRange();
    range.selectNodeContents(text);
    const iconBox = icon.getBoundingClientRect();
    const textBox = range.getBoundingClientRect();
    expect(Math.abs(middle(iconBox) - middle(textBox))).toBeLessThanOrEqual(1);
    expect(textBox.left - iconBox.right).toBeCloseTo(screen.getByTestId('gap').element().getBoundingClientRect().width, 0);
    expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(TARGET);
  });

  test('iconOnly is a 44px square with its icon in the middle, named by its aria-label', async () => {
    const label = word();
    const screen = await render(
      <DesignSystemRoot system={system}>
        <Button iconOnly variant="secondary" aria-label={label}>
          <PlusIcon />
        </Button>
      </DesignSystemRoot>,
    );
    const button = screen.getByRole('button', { name: label }).element();
    const box = button.getBoundingClientRect();
    expect(box.width).toBeCloseTo(TARGET, 0);
    expect(box.height).toBeCloseTo(TARGET, 0);
    const icon = button.querySelector('svg')?.getBoundingClientRect();
    if (!icon) {throw new Error('the button did not render its icon');}
    expect(Math.abs(middle(icon) - middle(box))).toBeLessThanOrEqual(1);
    expect(Math.abs(icon.left + icon.width / 2 - (box.left + box.width / 2))).toBeLessThanOrEqual(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
