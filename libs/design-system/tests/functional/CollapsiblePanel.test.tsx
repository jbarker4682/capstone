import { axe } from 'tools-test-isolated';
import { page, userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import {
  BAR_HEIGHT,
  Button,
  CollapsiblePanel,
  DesignSystemRoot,
  designSystems,
  isDesignSystemKey,
  PlusIcon,
  vars,
  type CollapsiblePanelProps,
  type Theme,
} from '../../src/index.ts';
import { fullHeight } from '../../src/Root.tsx';

// Generated labels: the panel works for any landmark name, heading, toggle names and content
const word = () => crypto.randomUUID().slice(0, 8);

function names() {
  return { label: word(), heading: word(), showLabel: word(), hideLabel: word(), content: word(), rail: word(), action: word() };
}

const options = Object.keys(designSystems).filter(isDesignSystemKey);
const centre = (box: DOMRect) => box.left + box.width / 2;

/** The bar the toggle starts. */
function barOf(toggle: Element): HTMLElement {
  const bar = toggle.parentElement;
  if (!bar) throw new Error('the toggle is not in a bar');
  return bar;
}

describe.each(options)('CollapsiblePanel bar (%s)', (system) => {
  // A probe as tall as the exported bar height and as wide as the border token, so the expected sizes come from them
  const probe = <div data-testid="probe" style={{ height: BAR_HEIGHT, width: vars['border.width'] }} />;

  test('open, the bar holds the toggle, the heading, then the action filling the line, and is BAR_HEIGHT tall over a border', async () => {
    const n = names();
    const screen = await render(
      <DesignSystemRoot system={system}>
        <CollapsiblePanel label={n.label} heading={n.heading} showLabel={n.showLabel} hideLabel={n.hideLabel} action={<Button>{n.action}</Button>}>
          <p>{n.content}</p>
        </CollapsiblePanel>
        {probe}
      </DesignSystemRoot>,
    );
    const hide = screen.getByRole('button', { name: n.hideLabel }).element();
    const heading = screen.getByRole('heading', { name: n.heading }).element();
    const action = screen.getByRole('button', { name: n.action }).element();
    const bar = barOf(hide);
    expect(bar.contains(action)).toBe(true);
    expect(hide.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const barStyle = getComputedStyle(bar);
    expect(action.getBoundingClientRect().right).toBeCloseTo(bar.getBoundingClientRect().right - Number.parseFloat(barStyle.paddingRight), 0);

    const size = screen.getByTestId('probe').element().getBoundingClientRect();
    expect(bar.getBoundingClientRect().height).toBeCloseTo(size.height, 0);
    expect(barStyle.borderBottomStyle).toBe('solid');
    expect(Number.parseFloat(barStyle.borderBottomWidth)).toBeCloseTo(size.width, 0);
    expect(await axe(screen.container)).toHaveNoViolations();

    await screen.getByRole('button', { name: n.hideLabel }).click();
    await expect.element(screen.getByRole('button', { name: n.action })).not.toBeInTheDocument();
  });

  test('closed, the bar and its divider span the rail, and the rail button is centred under the toggle', async () => {
    const n = names();
    const screen = await render(
      <DesignSystemRoot system={system}>
        {/* A row, as a page lays the panel out beside its content, so the closed panel is its rail's width */}
        <div style={{ display: 'flex' }}>
          <CollapsiblePanel
            label={n.label}
            showLabel={n.showLabel}
            hideLabel={n.hideLabel}
            defaultExpanded={false}
            action={<Button>{n.action}</Button>}
            rail={
              <Button iconOnly variant="secondary" aria-label={n.rail}>
                <PlusIcon />
              </Button>
            }
          >
            <p>{n.content}</p>
          </CollapsiblePanel>
          <p>{word()}</p>
        </div>
        {probe}
      </DesignSystemRoot>,
    );
    const show = screen.getByRole('button', { name: n.showLabel }).element();
    const railButton = screen.getByRole('button', { name: n.rail }).element().getBoundingClientRect();
    const aside = screen.getByRole('complementary', { name: n.label }).element().getBoundingClientRect();
    const bar = barOf(show).getBoundingClientRect();
    await expect.element(screen.getByRole('button', { name: n.action })).not.toBeInTheDocument();
    expect(bar.width).toBeCloseTo(aside.width, 0);
    expect(bar.height).toBeCloseTo(screen.getByTestId('probe').element().getBoundingClientRect().height, 0);
    expect(Math.abs(centre(railButton) - centre(show.getBoundingClientRect()))).toBeLessThanOrEqual(1);
    expect(railButton.left).toBeGreaterThanOrEqual(aside.left);
    expect(railButton.right).toBeLessThanOrEqual(aside.right);
    expect(railButton.top).toBeGreaterThanOrEqual(bar.bottom);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

describe.each<Theme>(['light', 'dark'])('CollapsiblePanel (%s)', (theme) => {
  test('opens by default as a named landmark; the toggle hides and shows it and says which', async () => {
    const n = names();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <CollapsiblePanel label={n.label} heading={n.heading} showLabel={n.showLabel} hideLabel={n.hideLabel} rail={<Button>{n.rail}</Button>}>
          <p>{n.content}</p>
        </CollapsiblePanel>
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('complementary', { name: n.label })).toBeVisible();
    const heading = screen.getByRole('heading', { name: n.heading, level: 2 });
    await expect.element(heading).toBeVisible();
    await expect.element(screen.getByText(n.content)).toBeVisible();
    const hide = screen.getByRole('button', { name: n.hideLabel });
    await expect.element(hide).toHaveAttribute('aria-expanded', 'true');
    // The toggle starts the bar, and the heading follows it there
    expect(hide.element().parentElement?.firstElementChild).toBe(hide.element());
    expect(hide.element().nextElementSibling).toBe(heading.element());
    await expect.element(screen.getByRole('button', { name: n.rail })).not.toBeInTheDocument();
    const toggleBox = hide.element().getBoundingClientRect();
    expect(toggleBox.width).toBeGreaterThanOrEqual(44);
    expect(toggleBox.height).toBeGreaterThanOrEqual(44);
    expect(await axe(screen.container)).toHaveNoViolations();

    await hide.click();
    const show = screen.getByRole('button', { name: n.showLabel });
    await expect.element(show).toHaveAttribute('aria-expanded', 'false');
    await expect.element(screen.getByText(n.content)).not.toBeVisible();
    await expect.element(screen.getByRole('heading', { name: n.heading })).not.toBeInTheDocument();
    await expect.element(screen.getByRole('button', { name: n.rail })).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();

    await show.click();
    await expect.element(screen.getByText(n.content)).toBeVisible();
  });

  test('without a heading, the open panel shows only the toggle above its content', async () => {
    const n = names();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <CollapsiblePanel label={n.label} showLabel={n.showLabel} hideLabel={n.hideLabel}>
          <p>{n.content}</p>
        </CollapsiblePanel>
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByText(n.content)).toBeVisible();
    expect(screen.getByRole('heading').query()).toBeNull();
    await screen.getByRole('button', { name: n.hideLabel }).click();
    await expect.element(screen.getByRole('button', { name: n.showLabel })).toHaveAttribute('aria-expanded', 'false');
    await expect.element(screen.getByText(n.content)).not.toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('defaultExpanded false starts closed; the keyboard opens it', async () => {
    const n = names();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <CollapsiblePanel label={n.label} heading={n.heading} showLabel={n.showLabel} hideLabel={n.hideLabel} defaultExpanded={false}>
          <p>{n.content}</p>
        </CollapsiblePanel>
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByText(n.content)).not.toBeVisible();
    await userEvent.tab();
    await expect.element(screen.getByRole('button', { name: n.showLabel })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect.element(screen.getByText(n.content)).toBeVisible();
    await expect.element(screen.getByRole('button', { name: n.hideLabel })).toHaveAttribute('aria-expanded', 'true');
  });
});

type PanelResize = NonNullable<CollapsiblePanelProps['resizable']>;

// Generic widths in rem, as a page passes them; the expected values below are read from these
const resize: PanelResize = { min: '12rem', max: '24rem', initial: '16rem' };
// The window splitter's published key step: one arrow key moves the edge one rem
const KEY_STEP_REM = 1;

const rem = (length: string) => Number.parseFloat(length);
const remPixels = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
const pixels = (rems: number) => rems * remPixels();

describe.each<Theme>(['light', 'dark'])('CollapsiblePanel, resizable (%s)', (theme) => {
  // The resize edge shows only on a full-height window, so each test sizes the window inside `fullHeight` and puts
  // the window back afterwards
  let before = { width: 0, height: 0 };
  beforeEach(async () => {
    before = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 800);
    await vi.waitFor(() => expect(window.matchMedia(fullHeight).matches).toBe(true));
  });
  afterEach(async () => {
    await page.viewport(before.width, before.height);
  });

  // The panel and its edge sit in a row, as a page lays them out beside its content
  async function renderResizable() {
    const n = names();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <div style={{ display: 'flex' }}>
          <CollapsiblePanel label={n.label} showLabel={n.showLabel} hideLabel={n.hideLabel} rail={<Button>{n.rail}</Button>} resizable={resize}>
            <p>{n.content}</p>
          </CollapsiblePanel>
          <p>{word()}</p>
        </div>
      </DesignSystemRoot>,
    );
    const separator = screen.getByRole('separator', { name: `Resize ${n.label}` });
    const valueNow = () => Number(separator.element().getAttribute('aria-valuenow'));
    return { n, screen, separator, valueNow };
  }

  test('the edge is a named, focusable window splitter for the panel, valued at its width in pixels', async () => {
    const { n, screen, separator, valueNow } = await renderResizable();
    const aside = screen.getByRole('complementary', { name: n.label }).element();
    await expect.element(separator).toBeVisible();
    await expect.element(separator).toHaveAttribute('aria-orientation', 'vertical');
    await expect.element(separator).toHaveAttribute('aria-controls', aside.id);
    await expect.element(separator).toHaveAttribute('aria-valuemin', '0');
    expect(Number(separator.element().getAttribute('aria-valuemax'))).toBeCloseTo(pixels(rem(resize.max)), 0);
    expect(valueNow()).toBeCloseTo(pixels(rem(resize.initial)), 0);
    // The panel (the landmark's flex item) is as wide as the splitter says
    expect(aside.parentElement?.getBoundingClientRect().width).toBeCloseTo(pixels(rem(resize.initial)), 0);
    await userEvent.tab();
    await expect.element(screen.getByRole('button', { name: n.hideLabel })).toHaveFocus();
    await userEvent.tab();
    await expect.element(separator).toHaveFocus();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('ArrowRight and ArrowLeft move the edge one rem; past the minimum the panel closes to its rail', async () => {
    const { n, screen, separator, valueNow } = await renderResizable();
    await userEvent.tab();
    await userEvent.tab();
    await expect.element(separator).toHaveFocus();

    await userEvent.keyboard('{ArrowRight}');
    await expect.poll(valueNow).toBeCloseTo(pixels(rem(resize.initial) + KEY_STEP_REM), 0);
    await userEvent.keyboard('{ArrowLeft}');
    await expect.poll(valueNow).toBeCloseTo(pixels(rem(resize.initial)), 0);

    // Down to the minimum the panel stays open; one more step closes it
    const toMinimum = (rem(resize.initial) - rem(resize.min)) / KEY_STEP_REM;
    for (let step = 0; step < toMinimum; step += 1) await userEvent.keyboard('{ArrowLeft}');
    await expect.poll(valueNow).toBeCloseTo(pixels(rem(resize.min)), 0);
    await expect.element(screen.getByRole('button', { name: n.hideLabel })).toHaveAttribute('aria-expanded', 'true');

    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(screen.getByRole('button', { name: n.showLabel })).toHaveAttribute('aria-expanded', 'false');
    await expect.element(screen.getByRole('button', { name: n.rail })).toBeVisible();
    await expect.element(screen.getByText(n.content)).not.toBeVisible();
    await expect.poll(valueNow).toBe(0);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('ArrowRight from the rail reopens the panel at its minimum width', async () => {
    const { n, screen, separator, valueNow } = await renderResizable();
    await screen.getByRole('button', { name: n.hideLabel }).click();
    await expect.element(screen.getByRole('button', { name: n.showLabel })).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(valueNow).toBe(0);

    // From the closed toggle, the rail's button comes next, then the edge
    await expect.element(screen.getByRole('button', { name: n.showLabel })).toHaveFocus();
    await userEvent.tab();
    await userEvent.tab();
    await expect.element(separator).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(screen.getByRole('button', { name: n.hideLabel })).toHaveAttribute('aria-expanded', 'true');
    await expect.element(screen.getByText(n.content)).toBeVisible();
    await expect.poll(valueNow).toBeCloseTo(pixels(rem(resize.min)), 0);
  });

  test('Enter on the edge closes the panel and reopens it at the width it had', async () => {
    const { n, screen, separator, valueNow } = await renderResizable();
    await userEvent.tab();
    await userEvent.tab();
    await expect.element(separator).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    await expect.element(screen.getByRole('button', { name: n.showLabel })).toHaveAttribute('aria-expanded', 'false');
    await expect.element(screen.getByRole('button', { name: n.rail })).toBeVisible();
    await expect.poll(valueNow).toBe(0);

    await userEvent.keyboard('{Enter}');
    await expect.element(screen.getByRole('button', { name: n.hideLabel })).toHaveAttribute('aria-expanded', 'true');
    await expect.element(screen.getByText(n.content)).toBeVisible();
    await expect.poll(valueNow).toBeCloseTo(pixels(rem(resize.initial)), 0);
  });

  test('dragging the edge past the minimum closes the panel to its rail', async () => {
    const { n, screen, separator, valueNow } = await renderResizable();
    const aside = screen.getByRole('complementary', { name: n.label });
    // Drop near the panel's own start, far left of its minimum width
    await userEvent.dragAndDrop(separator, aside, { targetPosition: { x: 1, y: 1 } });
    await expect.element(screen.getByRole('button', { name: n.showLabel })).toHaveAttribute('aria-expanded', 'false');
    await expect.element(screen.getByRole('button', { name: n.rail })).toBeVisible();
    await expect.poll(valueNow).toBe(0);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
