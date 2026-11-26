import { defaultDesignSystem, DesignSystemRoot, designSystems, isDesignSystemKey, PAGE_DESIGN_SYSTEM_ATTRIBUTE } from 'design-system';
import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import { applyStoredDesignSystem, chooseDesignSystem, DESIGN_SYSTEM_STORAGE_KEY, storedDesignSystem } from '../../src/design-system-choice.ts';
import { DesignSystemPicker } from '../../src/views/design-system-picker.tsx';

// The registry's options, so the host's tests hold for whatever options are registered; the guard passed to filter
// narrows each key to DesignSystemKey
const options = Object.keys(designSystems)
  .filter(isDesignSystemKey)
  .map((key) => designSystems[key]);
const otherKey = Object.keys(designSystems)
  .filter(isDesignSystemKey)
  .find((key) => key !== defaultDesignSystem);
if (otherKey === undefined) throw new Error('the registry has only one option');
const otherOption = designSystems[otherKey];

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
}

const pageChoice = () => document.documentElement.getAttribute(PAGE_DESIGN_SYSTEM_ATTRIBUTE);

afterEach(() => {
  document.documentElement.removeAttribute(PAGE_DESIGN_SYSTEM_ATTRIBUTE);
});

describe('DesignSystemPicker', () => {
  test('lists every registered option; choosing one keeps it and applies it to the page', async () => {
    const storage = memoryStorage();
    const screen = await render(
      <DesignSystemRoot>
        <DesignSystemPicker storage={storage} />
      </DesignSystemRoot>,
    );
    const trigger = screen.getByRole('button', { name: /Design system/ });
    await trigger.click();
    for (const option of options) await expect.element(screen.getByRole('option', { name: option.label })).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();

    await screen.getByRole('option', { name: otherOption.label }).click();
    expect(storage.getItem(DESIGN_SYSTEM_STORAGE_KEY)).toBe(otherKey);
    expect(pageChoice()).toBe(otherKey);
    await expect.element(trigger).toHaveTextContent(otherOption.label);
  });
});

describe('the stored choice', () => {
  test('is applied to the page at start', () => {
    applyStoredDesignSystem(memoryStorage({ [DESIGN_SYSTEM_STORAGE_KEY]: otherKey }));
    expect(pageChoice()).toBe(otherKey);
  });

  test('a storage that throws still switches the page, and reading from it gives the default', () => {
    const failing: Storage = {
      ...memoryStorage(),
      getItem: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };
    chooseDesignSystem(failing, otherKey);
    expect(pageChoice()).toBe(otherKey);
    expect(storedDesignSystem(failing)).toBe(defaultDesignSystem);
  });

  test.each([['nothing stored', {}], ['an unregistered value', { [DESIGN_SYSTEM_STORAGE_KEY]: 'not-an-option' }]])(
    'gives the default with %s',
    (_case, stored: Record<string, string>) => {
      expect(storedDesignSystem(memoryStorage(stored))).toBe(defaultDesignSystem);
    },
  );
});
