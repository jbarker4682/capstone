import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { FieldError, Label, Text, TextArea as AriaTextArea, TextField as AriaTextField } from 'react-aria-components';
import { fieldCss, focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { remPixels } from './rem-pixels.ts';
import { useStyles } from './styles.ts';
import type { TextFieldProps } from './TextField.tsx';

export interface TextAreaProps extends TextFieldProps {
  /** The lines it grows to; past them its text scrolls. Default 8. */
  maxRows?: number;
  /**
   * Enter submits the field's form and Shift+Enter adds a line. Not while an input method is composing, where Enter
   * picks the composed text, and not while disabled.
   */
  submitOnEnter?: boolean;
  /**
   * No border or background of its own, for a container that draws them (e.g. a question box), and a smaller inner
   * padding. Its label has `space.3` under it, the container's padding, so the label has equal space above and below.
   */
  bare?: boolean;
  /**
   * Shows no label: the label still names the field (aria-label), for a field whose purpose its surroundings and
   * placeholder make plain, e.g. a question box with an Ask button.
   */
  hideLabel?: boolean;
}

const textArea = '[data-ds] .ds-textarea';
const bareField = '[data-ds] .ds-field.ds-field--bare';

// One line at first, then as tall as its text up to its rows (--ds-textarea-rows lines plus its padding and border),
// then the text scrolls inside it. The bare rules outrank the state rules, so a bare text area stays bare when disabled.
// The placeholder is drawn at full opacity in the muted colour, which keeps 4.5:1 on the surface and on a raised
// container (WCAG 1.4.3), where browsers' default placeholders are fainter
export const textAreaCss = `${textArea} { font: inherit; padding: ${vars['space.2']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; background: ${vars['theme.surface']}; color: ${vars['theme.text']}; resize: none; overflow-y: auto; max-height: calc(var(--ds-textarea-rows) * 1lh + 2 * ${vars['space.2']} + 2 * ${vars['border.width']}); }
${textArea}::placeholder { color: ${vars['theme.text-muted']}; opacity: 1; }
${textArea}[data-invalid] { border-color: ${vars['theme.danger']}; }
${textArea}[data-disabled] { border-color: ${vars['theme.disabled']}; background: ${vars['theme.surface-raised']}; }
${bareField} { gap: ${vars['space.3']}; }
${bareField} .ds-textarea { padding: ${vars['space.2']} ${vars['space.3']}; border: 0; background: transparent; max-height: calc(var(--ds-textarea-rows) * 1lh + 2 * ${vars['space.2']}); }
${focusRing(textArea)}
${preferences(textArea)}`;

const DEFAULT_MAX_ROWS = 8;

// Sizes the text area to its text: back to one line first, so it shrinks when text is deleted, then its content
// height plus its borders (scrollHeight leaves them out, and the height is border-box), in rem
function fitToText(element: HTMLTextAreaElement): void {
  element.style.height = 'auto';
  // Under an ancestor with display: none (a suspended route, a closed panel) there is no layout and scrollHeight is 0;
  // writing that would keep the field 0 tall once it shows, so `auto` over its one row stands until the next fit
  if (element.scrollHeight === 0) return;
  const style = getComputedStyle(element);
  const borders = Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth);
  element.style.height = `${(element.scrollHeight + borders) / remPixels()}rem`;
}

/** A multi-line text field that grows with its text; the same props as `TextField`. */
export function TextArea({
  label,
  description,
  errorMessage,
  placeholder,
  maxRows = DEFAULT_MAX_ROWS,
  submitOnEnter = false,
  bare = false,
  hideLabel = false,
  onChange,
  ...props
}: TextAreaProps) {
  useStyles('field', fieldCss);
  useStyles('text-area', textAreaCss);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    if (ref.current) fitToText(ref.current);
  };
  // Typing sizes it in onChange below (the text is already in the element, controlled or not); a value the page sets
  // (a draft restored, the box cleared after sending) sizes it here
  useLayoutEffect(fit, [props.value]);
  // A custom property is not in CSSProperties, so the declared type adds it rather than casting
  const style: CSSProperties & Record<'--ds-textarea-rows', string> = { '--ds-textarea-rows': String(maxRows) };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || props.isDisabled === true) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };
  return (
    <AriaTextField
      {...props}
      {...(hideLabel && { 'aria-label': label })}
      onChange={(value) => {
        fit();
        onChange?.(value);
      }}
      className={bare ? 'ds-field ds-field--bare' : 'ds-field'}
    >
      {!hideLabel && <Label className="ds-label">{label}</Label>}
      <AriaTextArea
        ref={ref}
        rows={1}
        style={style}
        className="ds-textarea"
        {...(placeholder !== undefined && { placeholder })}
        {...(submitOnEnter && { onKeyDown })}
      />
      {description && (
        <Text slot="description" className="ds-description">
          {description}
        </Text>
      )}
      <FieldError className="ds-error">{errorMessage}</FieldError>
    </AriaTextField>
  );
}
