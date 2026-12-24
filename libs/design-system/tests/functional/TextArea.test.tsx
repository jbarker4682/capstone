import { useState } from 'react';
import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, designSystems, isDesignSystemKey, TextArea, vars, type Theme } from '../../src/index.ts';

// Generated labels and text: the field works for any label and any text
const word = () => crypto.randomUUID().slice(0, 8);
const lines = (count: number) => Array.from({ length: count }, word).join('\n');

const options = Object.keys(designSystems).filter(isDesignSystemKey);
const themes: Theme[] = ['light', 'dark'];

/** The text area itself, for measuring. */
function textAreaOf(element: Element): HTMLTextAreaElement {
  if (!(element instanceof HTMLTextAreaElement)) {throw new Error('the field is not a text area');}
  return element;
}

/** A form that sends the text area's text, as a question box does, and waits while a send is running. */
function Sender({ label, onSend }: { label: string; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSend(text);
        setSending(true);
      }}
    >
      <TextArea label={label} value={text} onChange={setText} isDisabled={sending} submitOnEnter />
    </form>
  );
}

/** A text area cleared while an ancestor hides it, as a host's router hides a page it suspends, then shown again. */
function ClearedWhileHidden({ label, bare, text }: { label: string; bare: boolean; text: string }) {
  const [value, setValue] = useState(text);
  const [hidden, setHidden] = useState(false);
  return (
    <>
      <div style={{ display: hidden ? 'none' : 'block' }}>
        <TextArea label={label} value={value} onChange={setValue} bare={bare} />
      </div>
      <button
        type="button"
        onClick={() => {
          setHidden(true);
          setValue('');
        }}
      >
        Hide and clear
      </button>
      <button type="button" onClick={() => setHidden(false)}>
        Show
      </button>
    </>
  );
}

/** A text area's height for `count` lines: its own line height times the lines, plus its padding and border. */
function heightOf(element: HTMLTextAreaElement, count: number): number {
  const style = getComputedStyle(element);
  const frame = ['padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width'].reduce((sum, side) => sum + Number.parseFloat(style.getPropertyValue(side)), 0);
  return count * Number.parseFloat(style.lineHeight) + frame;
}

describe.each(themes)('TextArea (%s)', (theme) => {
  test('is a multi-line text box named by its label and described by its description; Enter adds a line', async () => {
    const [label, description, first, second] = [word(), word(), word(), word()];
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <TextArea label={label} description={description} />
      </DesignSystemRoot>,
    );
    const box = screen.getByRole('textbox', { name: label });
    expect(textAreaOf(box.element()).rows).toBe(1);
    await expect.element(box).toHaveAccessibleDescription(description);
    await userEvent.tab();
    await expect.element(box).toHaveFocus();
    await userEvent.keyboard(`${first}{Enter}${second}`);
    await expect.element(box).toHaveValue(`${first}\n${second}`);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('announces the invalid state with its message, and a disabled one is disabled', async () => {
    const [label, message, disabled] = [word(), word(), word()];
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <TextArea label={label} isInvalid errorMessage={message} />
        <TextArea label={disabled} isDisabled />
      </DesignSystemRoot>,
    );
    const box = screen.getByRole('textbox', { name: label });
    await expect.element(box).toHaveAttribute('aria-invalid', 'true');
    await expect.element(box).toHaveAccessibleDescription(message);
    await expect.element(screen.getByRole('textbox', { name: disabled })).toBeDisabled();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('with submitOnEnter, Enter submits its form once and Shift+Enter adds a line', async () => {
    const onSend = vi.fn();
    const [label, first, second] = [word(), word(), word()];
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Sender label={label} onSend={onSend} />
      </DesignSystemRoot>,
    );
    const box = screen.getByRole('textbox', { name: label });
    await userEvent.tab();
    await userEvent.keyboard(`${first}{Shift>}{Enter}{/Shift}${second}`);
    await expect.element(box).toHaveValue(`${first}\n${second}`);
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith(`${first}\n${second}`);
    // Enter sent the text rather than adding a line to it
    await expect.element(box).toHaveValue(`${first}\n${second}`);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('Enter while an input method is composing, or while the field is disabled, sends nothing', async () => {
    const onSend = vi.fn();
    const label = word();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Sender label={label} onSend={onSend} />
      </DesignSystemRoot>,
    );
    const box = screen.getByRole('textbox', { name: label });
    await box.fill(word());
    // No browser driver composes text, so the composing keydown is dispatched as the browser would send it
    const enter = (init: KeyboardEventInit) => box.element().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }));
    enter({ isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
    enter({});
    expect(onSend).toHaveBeenCalledTimes(1);

    // The send disables the field, as a running turn does; Enter then sends nothing more
    await expect.element(box).toBeDisabled();
    enter({});
    expect(onSend).toHaveBeenCalledTimes(1);
  });
});

describe.each(options.flatMap((system) => [false, true].map((bare) => ({ system, bare }))))('TextArea sizing ($system, bare: $bare)', ({ system, bare }) => {
  test('starts at one line, grows with its text to maxRows, then scrolls, and shrinks when text is deleted', async () => {
    const label = word();
    const maxRows = 3;
    const screen = await render(
      <DesignSystemRoot system={system}>
        <div style={{ width: '20rem' }}>
          <TextArea label={label} maxRows={maxRows} bare={bare} />
        </div>
      </DesignSystemRoot>,
    );
    const box = screen.getByRole('textbox', { name: label });
    const element = textAreaOf(box.element());
    // Expected heights from the text area's own line, padding and border
    const offBy = (count: number) => () => Math.abs(element.getBoundingClientRect().height - heightOf(element, count));

    expect(offBy(1)()).toBeLessThanOrEqual(1);
    await box.fill(lines(2));
    await expect.poll(offBy(2)).toBeLessThanOrEqual(1);
    await box.fill(lines(maxRows + 3));
    await expect.poll(offBy(maxRows)).toBeLessThanOrEqual(1);
    expect(element.scrollHeight).toBeGreaterThan(element.clientHeight);
    await box.fill(word());
    await expect.poll(offBy(1)).toBeLessThanOrEqual(1);
  });

  // A hidden element has no layout, so its measured height is 0; written down, it kept the field 0 tall once shown
  test('cleared while hidden, it shows again at one line, not collapsed', async () => {
    const label = word();
    const screen = await render(
      <DesignSystemRoot system={system}>
        <div style={{ width: '20rem' }}>
          <ClearedWhileHidden label={label} bare={bare} text={lines(2)} />
        </div>
      </DesignSystemRoot>,
    );
    const element = textAreaOf(screen.getByRole('textbox', { name: label }).element());
    await screen.getByRole('button', { name: 'Hide and clear' }).click();
    await screen.getByRole('button', { name: 'Show' }).click();
    await expect.poll(() => Math.abs(element.getBoundingClientRect().height - heightOf(element, 1))).toBeLessThanOrEqual(1);
  });
});

describe.each(options)('TextArea, bare (%s)', (system) => {
  test('draws no border or background, pads its text space.2 by space.3, keeps its focus ring, and has space.3 between its label and its text', async () => {
    const label = word();
    const screen = await render(
      <DesignSystemRoot system={system}>
        <TextArea label={label} bare />
        <div data-testid="probe" style={{ height: vars['space.3'] }} />
        <div data-testid="padding" style={{ height: vars['space.2'], width: vars['space.3'] }} />
      </DesignSystemRoot>,
    );
    const box = screen.getByRole('textbox', { name: label });
    const element = textAreaOf(box.element());
    const style = getComputedStyle(element);
    expect(style.borderTopStyle).toBe('none');
    expect(style.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    const padding = screen.getByTestId('padding').element().getBoundingClientRect();
    expect(Number.parseFloat(style.paddingTop)).toBeCloseTo(padding.height, 0);
    expect(Number.parseFloat(style.paddingInlineStart)).toBeCloseTo(padding.width, 0);
    const labelBox = screen.getByText(label).element().getBoundingClientRect();
    expect(element.getBoundingClientRect().top - labelBox.bottom).toBeCloseTo(screen.getByTestId('probe').element().getBoundingClientRect().height, 0);
    await userEvent.tab();
    await expect.element(box).toHaveFocus();
    expect(getComputedStyle(element).outlineStyle).toBe('solid');
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

describe.each(options.flatMap((system) => themes.map((theme) => ({ system, theme }))))('TextArea, hidden label ($system, $theme)', ({ system, theme }) => {
  test('shows no label but stays named by it, and draws its placeholder in the muted colour at full opacity', async () => {
    const [label, placeholder] = [word(), word()];
    const screen = await render(
      <DesignSystemRoot system={system} theme={theme}>
        <TextArea label={label} hideLabel bare placeholder={placeholder} />
        <div data-testid="probe" style={{ color: vars['theme.text-muted'] }} />
      </DesignSystemRoot>,
    );
    const box = screen.getByRole('textbox', { name: label });
    await expect.element(box).toHaveAccessibleName(label);
    await expect.element(box).toHaveAttribute('placeholder', placeholder);
    expect(screen.getByText(label).query()).toBeNull();
    const shown = getComputedStyle(box.element(), '::placeholder');
    expect(shown.color).toBe(getComputedStyle(screen.getByTestId('probe').element()).color);
    expect(shown.opacity).toBe('1');
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
