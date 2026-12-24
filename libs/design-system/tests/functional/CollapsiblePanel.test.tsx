import { useState } from 'react';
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
  type CollapsiblePanelTiers,
  type Theme,
} from '../../src/index.ts';
import { FULL_HEIGHT, SHORT_WINDOW } from '../../src/components/DesignSystemRoot/constants.ts';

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
  if (!bar) {throw new Error('the toggle is not in a bar');}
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
    await vi.waitFor(() => expect(window.matchMedia(FULL_HEIGHT).matches).toBe(true));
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
    for (let step = 0; step < toMinimum; step += 1) {await userEvent.keyboard('{ArrowLeft}');}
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

  test('the edge lies over the panel border: grabbed just inside or just outside it, its line on it, and the content starting at it', async () => {
    const { n, screen, separator } = await renderResizable();
    const edge = separator.element();
    const panel = screen.getByRole('complementary', { name: n.label }).element().parentElement;
    if (!panel) {throw new Error('the landmark has no panel around it');}
    const box = panel.getBoundingClientRect();
    const border = Number.parseFloat(getComputedStyle(panel).borderInlineEndWidth);
    const middle = box.top + box.height / 2;
    // One pixel inside the border, in the panel, and one pixel past it, over the content: both grab the edge
    expect(document.elementFromPoint(box.right - border - 1, middle)).toBe(edge);
    expect(document.elementFromPoint(box.right + 1, middle)).toBe(edge);
    // The line (the edge's ::before, shown on hover, focus and drag) covers the border
    const line = getComputedStyle(edge, '::before');
    const lineStart = edge.getBoundingClientRect().left + Number.parseFloat(line.left);
    const lineEnd = lineStart + Number.parseFloat(line.width);
    expect(lineStart).toBeLessThanOrEqual(box.right - border + 0.5);
    expect(lineEnd).toBeGreaterThanOrEqual(box.right - 0.5);
    // No gap between the panel and the content beside it
    const beside = edge.nextElementSibling;
    if (!beside) {throw new Error('nothing follows the edge');}
    expect(beside.getBoundingClientRect().left).toBeCloseTo(box.right, 0);
  });
});

type Names = ReturnType<typeof names>;

// Generic widths in rem, as a page passes them, with room for the resizable panel's initial width beside the content's
// minimum from `railBelow` up; each row width a test uses is read from them
const tiersOf = (): CollapsiblePanelTiers => ({ container: `row-${word()}`, railBelow: 50, hiddenBelow: 30, contentMin: 34 });
const rowWidths = (tiers: CollapsiblePanelTiers) => ({ top: tiers.railBelow, middle: (tiers.hiddenBelow + tiers.railBelow) / 2, hidden: tiers.hiddenBelow - 1 });

interface TieredProps {
  theme: Theme;
  n: Names;
  tiers: CollapsiblePanelTiers;
  width: number;
  /** The page's own control that opens the drawer, for the tier without a rail. */
  opener: string;
}

// A page row as the tiers expect it: a named inline-size container holding the panel and the content, the page owning
// the drawer's open state
function Tiered({ theme, n, tiers, width, opener }: TieredProps) {
  const [open, setOpen] = useState(false);
  return (
    <DesignSystemRoot theme={theme}>
      <Button onPress={() => setOpen(true)}>{opener}</Button>
      <div data-testid="row" style={{ display: 'flex', containerType: 'inline-size', containerName: tiers.container, width: `${width}rem` }}>
        <CollapsiblePanel
          label={n.label}
          heading={n.heading}
          showLabel={n.showLabel}
          hideLabel={n.hideLabel}
          resizable={resize}
          tiers={tiers}
          drawerOpen={open}
          onDrawerOpenChange={setOpen}
          action={<Button>{n.action}</Button>}
          rail={<Button>{n.rail}</Button>}
        >
          <p>{n.content}</p>
        </CollapsiblePanel>
        <p data-testid="beside" style={{ flex: 1 }}>
          {word()}
        </p>
      </div>
    </DesignSystemRoot>
  );
}

/** The copies of a text on the page, shown or not. */
const copiesOf = (text: string) => [...document.querySelectorAll('p')].filter((element) => element.textContent === text).length;

describe.each<Theme>(['light', 'dark'])('CollapsiblePanel, tiers (%s)', (theme) => {
  // A window large enough for every row width the tests set, and tall enough to fill
  let before = { width: 0, height: 0 };
  beforeEach(async () => {
    before = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 800);
    await vi.waitFor(() => expect(window.matchMedia(SHORT_WINDOW).matches).toBe(false));
  });
  afterEach(async () => {
    await page.viewport(before.width, before.height);
  });

  async function renderTiered(tier: keyof ReturnType<typeof rowWidths>) {
    const n = names();
    const tiers = tiersOf();
    const opener = word();
    const screen = await render(<Tiered theme={theme} n={n} tiers={tiers} width={rowWidths(tiers)[tier]} opener={opener} />);
    return { n, tiers, opener, screen, row: screen.getByTestId('row').element() };
  }

  test("from railBelow up, the panel and its edge sit beside the content, never wider than the row less the content's minimum", async () => {
    const { n, tiers, screen } = await renderTiered('top');
    const aside = screen.getByRole('complementary', { name: n.label });
    await expect.element(aside).toBeVisible();
    await expect.element(screen.getByRole('button', { name: n.hideLabel })).toHaveAttribute('aria-expanded', 'true');
    const separator = screen.getByRole('separator', { name: `Resize ${n.label}` });
    await expect.element(separator).toBeVisible();
    await expect.element(screen.getByRole('button', { name: n.rail })).not.toBeInTheDocument();
    expect(await axe(screen.container)).toHaveNoViolations();

    // Widening the panel past the cap leaves it at the cap, and the content at its minimum
    const edge = separator.element();
    if (!(edge instanceof HTMLElement)) {throw new Error('the edge is not an HTML element');}
    edge.focus();
    await expect.element(separator).toHaveFocus();
    const steps = rem(resize.max) - rem(resize.initial);
    for (let step = 0; step < steps; step += 1) {await userEvent.keyboard('{ArrowRight}');}
    const cap = pixels(rowWidths(tiers).top - tiers.contentMin);
    await vi.waitFor(() => expect(aside.element().getBoundingClientRect().width).toBeLessThanOrEqual(cap + 1));
    expect(screen.getByTestId('beside').element().getBoundingClientRect().width).toBeGreaterThanOrEqual(pixels(tiers.contentMin) - 1);
  });

  test("from hiddenBelow up, only the rail shows; its button opens the drawer with the panel's content, and Escape returns focus to it", async () => {
    const { n, screen } = await renderTiered('middle');
    // The panel stays open (the user's choice) but out of the row: its toggle and edge are not in the accessibility tree
    await expect.element(screen.getByRole('button', { name: n.hideLabel })).not.toBeInTheDocument();
    await expect.element(screen.getByRole('separator')).not.toBeInTheDocument();
    await expect.element(screen.getByRole('complementary', { name: n.label })).toBeVisible();
    await expect.element(screen.getByRole('button', { name: n.rail })).toBeVisible();
    const show = screen.getByRole('button', { name: n.showLabel });
    await expect.element(show).toHaveAttribute('aria-expanded', 'false');
    await expect.element(show).toHaveAttribute('aria-haspopup', 'dialog');
    expect(await axe(screen.container)).toHaveNoViolations();

    await show.click();
    const drawer = screen.getByRole('dialog', { name: n.label });
    await expect.element(drawer).toBeVisible();
    await expect.element(drawer.getByText(n.content)).toBeVisible();
    await expect.element(drawer.getByRole('button', { name: n.action })).toBeVisible();
    await expect.element(drawer.getByRole('heading', { name: n.heading })).toBeVisible();
    // The content and the action move into the drawer: one copy each, so ids and refs inside stay unique
    expect(copiesOf(n.content)).toBe(1);
    expect(await axe(screen.container)).toHaveNoViolations();

    await userEvent.keyboard('{Escape}');
    await expect.element(drawer).not.toBeInTheDocument();
    await expect.element(show).toHaveFocus();
    await expect.element(show).toHaveAttribute('aria-expanded', 'false');
  });

  test("below hiddenBelow nothing shows in the row; the page's own control opens the drawer, and its toggle closes it", async () => {
    const { n, opener, screen } = await renderTiered('hidden');
    await expect.element(screen.getByRole('complementary', { name: n.label })).not.toBeInTheDocument();
    await expect.element(screen.getByRole('separator')).not.toBeInTheDocument();
    await expect.element(screen.getByRole('button', { name: n.showLabel })).not.toBeInTheDocument();
    expect(await axe(screen.container)).toHaveNoViolations();

    await screen.getByRole('button', { name: opener }).click();
    const drawer = screen.getByRole('dialog', { name: n.label });
    await expect.element(drawer.getByText(n.content)).toBeVisible();
    await drawer.getByRole('button', { name: n.hideLabel }).click();
    await expect.element(drawer).not.toBeInTheDocument();
    await expect.element(screen.getByRole('button', { name: opener })).toHaveFocus();
  });

  test('on a window too short to fill, nothing shows in the row, however wide it is', async () => {
    const { n, screen } = await renderTiered('top');
    await page.viewport(1280, 400);
    await vi.waitFor(() => expect(window.matchMedia(SHORT_WINDOW).matches).toBe(true));
    await expect.element(screen.getByRole('complementary', { name: n.label })).not.toBeInTheDocument();
    await expect.element(screen.getByRole('separator')).not.toBeInTheDocument();
  });

  test("width never changes the user's open or closed choice: closed beside the content, it is closed again once the row is wide again", async () => {
    const { n, tiers, screen, row } = await renderTiered('top');
    await screen.getByRole('button', { name: n.hideLabel }).click();
    await expect.element(screen.getByRole('button', { name: n.showLabel })).toHaveAttribute('aria-expanded', 'false');

    row.style.width = `${rowWidths(tiers).middle}rem`;
    await expect.element(screen.getByRole('separator')).not.toBeInTheDocument();
    await expect.element(screen.getByRole('button', { name: n.showLabel })).toHaveAttribute('aria-haspopup', 'dialog');

    row.style.width = `${rowWidths(tiers).top}rem`;
    await expect.element(screen.getByRole('separator')).toBeVisible();
    const show = screen.getByRole('button', { name: n.showLabel });
    await expect.element(show).toHaveAttribute('aria-expanded', 'false');
    await expect.element(show).not.toHaveAttribute('aria-haspopup');
    await show.click();
    await expect.element(screen.getByText(n.content)).toBeVisible();
  });
});
