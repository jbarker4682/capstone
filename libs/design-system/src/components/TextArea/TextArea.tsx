import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { FieldError, Label, Text, TextArea as AriaTextArea, TextField as AriaTextField } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { FIELD_CSS } from '../../styles.ts';
import { DEFAULT_MAX_ROWS } from './constants.ts';
import { fitToText } from './functions/fit-to-text.ts';
import { TEXT_AREA_CSS } from './styles.ts';
import type { TextAreaProps } from './types.ts';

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
  useStyles('field', FIELD_CSS);
  useStyles('text-area', TEXT_AREA_CSS);

  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    if (ref.current) {
      fitToText(ref.current);
    }
  };

  // Typing sizes it in onChange below (the text is already in the element, controlled or not); a value the page sets
  // (a draft restored, the box cleared after sending) sizes it here
  useLayoutEffect(fit, [props.value]);

  // A custom property is not in CSSProperties, so the declared type adds it rather than casting
  const style: CSSProperties & Record<'--ds-textarea-rows', string> = { '--ds-textarea-rows': String(maxRows) };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || props.isDisabled === true) {
      return;
    }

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
