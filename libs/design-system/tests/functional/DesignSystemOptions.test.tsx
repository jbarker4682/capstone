import { page } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import {
  Button,
  DesignSystemRoot,
  defaultDesignSystem,
  designSystems,
  isDesignSystemKey,
  PAGE_DESIGN_SYSTEM_ATTRIBUTE,
  setPageDesignSystem,
} from '../../src/index.ts';
import { FULL_HEIGHT } from '../../src/components/DesignSystemRoot/constants.ts';

// Any registered option other than the default; the registry test requires more than one
const other = Object.keys(designSystems)
  .filter(isDesignSystemKey)
  .find((key) => key !== defaultDesignSystem);
if (other === undefined) {throw new Error('the registry has only one option');}

const rootOf = (element: Element) => element.closest('[data-ds]');

// The token style elements on the page, by option key (data-ds-style is `<instance>:tokens:<key>`)
const tokenSheets = () =>
  [...document.head.querySelectorAll<HTMLStyleElement>('style[data-ds-style]')]
    .map((element) => element.dataset['dsStyle']?.split(':') ?? [])
    .filter(([, kind]) => kind === 'tokens')
    .map(([, , key]) => key);

afterEach(() => {
  document.documentElement.removeAttribute(PAGE_DESIGN_SYSTEM_ATTRIBUTE);
});

test('a root follows the page choice, and switches when it changes', async () => {
  const screen = await render(
    <DesignSystemRoot>
      <Button>Follow</Button>
    </DesignSystemRoot>,
  );
  const root = () => rootOf(screen.getByRole('button', { name: 'Follow' }).element());
  expect(root()?.getAttribute('data-ds-system')).toBe(defaultDesignSystem);
  expect(tokenSheets()).toEqual([defaultDesignSystem]);

  setPageDesignSystem(other);
  await expect.poll(() => root()?.getAttribute('data-ds-system')).toBe(other);
  expect(tokenSheets()).toEqual([other]);
  expect(getComputedStyle(root() ?? document.body).getPropertyValue('--ds-theme-surface').trim()).not.toBe('');
});

test('a pinned root keeps its option whatever the page chose', async () => {
  setPageDesignSystem(other);
  const screen = await render(
    <>
      <DesignSystemRoot system={defaultDesignSystem}>
        <Button>Pinned</Button>
      </DesignSystemRoot>
      <DesignSystemRoot>
        <Button>Follows</Button>
      </DesignSystemRoot>
    </>,
  );
  expect(rootOf(screen.getByRole('button', { name: 'Pinned' }).element())?.getAttribute('data-ds-system')).toBe(defaultDesignSystem);
  expect(rootOf(screen.getByRole('button', { name: 'Follows' }).element())?.getAttribute('data-ds-system')).toBe(other);
  expect(tokenSheets().sort()).toEqual([defaultDesignSystem, other].sort());
});

test('an unregistered page value gives the default', async () => {
  document.documentElement.setAttribute(PAGE_DESIGN_SYSTEM_ATTRIBUTE, 'not-an-option');
  const screen = await render(
    <DesignSystemRoot>
      <Button>Fallback</Button>
    </DesignSystemRoot>,
  );
  expect(rootOf(screen.getByRole('button', { name: 'Fallback' }).element())?.getAttribute('data-ds-system')).toBe(defaultDesignSystem);
});

test('the page root fills the viewport and removes the body margin, until it unmounts', async () => {
  const screen = await render(
    <DesignSystemRoot page>
      <Button>Page</Button>
    </DesignSystemRoot>,
  );
  const root = rootOf(screen.getByRole('button', { name: 'Page' }).element());
  expect(getComputedStyle(document.body).marginTop).toBe('0px');
  expect(root && getComputedStyle(root).minHeight).not.toBe('0px');
  await screen.unmount();
  expect(document.head.querySelector('style[data-ds-style$=":document"]')).toBeNull();
});

describe('a full-height window', () => {
  let before = { width: 0, height: 0 };
  beforeEach(async () => {
    before = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 800);
    await vi.waitFor(() => expect(window.matchMedia(FULL_HEIGHT).matches).toBe(true));
  });
  afterEach(async () => {
    await page.viewport(before.width, before.height);
  });

  test('the page root is the window height, and a root with fill takes the space left in it', async () => {
    const screen = await render(
      <DesignSystemRoot page>
        <Button>Above</Button>
        <DesignSystemRoot fill>
          <Button>Fill</Button>
        </DesignSystemRoot>
      </DesignSystemRoot>,
    );
    const pageRoot = rootOf(screen.getByRole('button', { name: 'Above' }).element());
    const fillRoot = rootOf(screen.getByRole('button', { name: 'Fill' }).element());
    if (!pageRoot || !fillRoot) {throw new Error('a root did not render');}
    expect(pageRoot.hasAttribute('data-ds-fill')).toBe(false);
    expect(fillRoot.hasAttribute('data-ds-fill')).toBe(true);
    await vi.waitFor(() => expect(pageRoot.getBoundingClientRect().height).toBeCloseTo(window.innerHeight, 0));
    const above = screen.getByRole('button', { name: 'Above' }).element().getBoundingClientRect();
    const filled = fillRoot.getBoundingClientRect();
    expect(filled.top).toBeCloseTo(above.bottom, 0);
    expect(filled.bottom).toBeCloseTo(pageRoot.getBoundingClientRect().bottom, 0);
  });
});
