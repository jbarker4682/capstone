import { defaultDesignSystem, designSystems, isDesignSystemKey, PAGE_DESIGN_SYSTEM_ATTRIBUTE, setPageDesignSystem } from 'design-system';
import { axe } from 'tools-test-isolated';
import { randomSource } from 'tools-test-isolated/generate';
import { render } from 'tools-test-isolated/react';
import { SignInPrompt } from '../../src/views/sign-in-prompt.tsx';
import { SignInUnavailable } from '../../src/views/sign-in-unavailable.tsx';

// The generic views a session state renders: the problem text an option hands in is generated, so they show any
// option's. The prompt appears only after a sign-in that did not finish (Phase 4 plan D8)
describe.each([1, 2, 3])('SignInPrompt (seed %i)', (seed) => {
  const random = randomSource(seed);
  const problem = Array.from({ length: random.int(3, 8) }, () => random.word()).join(' ');

  test('says sign-in did not finish, shows why as an alert, and Sign in calls the option', async () => {
    const onSignIn = vi.fn();
    const screen = await render(<SignInPrompt problem={problem} onSignIn={onSignIn} />);
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Sign-in did not finish' })).toBeVisible();
    await expect.element(screen.getByRole('alert')).toHaveTextContent(problem);
    expect(document.title).toContain('Sign in');
    await screen.getByRole('button', { name: 'Sign in' }).click();
    expect(onSignIn).toHaveBeenCalledOnce();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('without a problem, shows no alert', async () => {
    const screen = await render(<SignInPrompt onSignIn={() => {}} />);
    await expect.element(screen.getByRole('button', { name: 'Sign in' })).toBeVisible();
    expect(screen.getByRole('alert').query()).toBeNull();
  });
});

describe('SignInUnavailable', () => {
  test('says sign-in is unavailable, as an alert, with Try again', async () => {
    const onRetry = vi.fn();
    const screen = await render(<SignInUnavailable onRetry={onRetry} />);
    await expect.element(screen.getByRole('alert')).toHaveTextContent('Sign-in is unavailable right now.');
    await screen.getByRole('button', { name: 'Try again' }).click();
    expect(onRetry).toHaveBeenCalledOnce();
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

// They show before sign-in, so a stored choice of another design system never applies to them (owner, 2026-11-25)
describe('the sign-in failure screens', () => {
  const other = Object.keys(designSystems)
    .filter(isDesignSystemKey)
    .find((key) => key !== defaultDesignSystem);

  afterEach(() => {
    document.documentElement.removeAttribute(PAGE_DESIGN_SYSTEM_ATTRIBUTE);
  });

  test.each([
    ['SignInPrompt', <SignInPrompt key="prompt" onSignIn={() => {}} />, 'Sign in'],
    ['SignInUnavailable', <SignInUnavailable key="unavailable" onRetry={() => {}} />, 'Try again'],
  ])('%s stays on the default design system when the page chose another', async (_name, view, button) => {
    if (other === undefined) {throw new Error('the registry has only one option');}
    setPageDesignSystem(other);
    const screen = await render(view);
    const root = screen.getByRole('button', { name: button }).element().closest('[data-ds]');
    expect(root?.getAttribute('data-ds-system')).toBe(defaultDesignSystem);
  });
});
