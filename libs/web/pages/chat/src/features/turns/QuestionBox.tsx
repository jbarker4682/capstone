import { Button, TextArea, vars } from 'design-system';
import type { CSSProperties, FormEvent } from 'react';

export interface QuestionBoxProps {
  prompt: string;
  onChange: (prompt: string) => void;
  /** A turn is running: the box waits for it (one turn at a time). */
  pending: boolean;
  /** Why the last prompt was not sent, in plain words. */
  issue: string | undefined;
  onSubmit: () => void;
}

// One rounded, raised box: the question takes the width, and Ask sits in a row under it, at the end. The box's
// padding is the space above "Your question"; the bare field puts the same space under it
const box: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: vars['space.3'],
  padding: vars['space.3'],
  border: `${vars['border.width']} solid ${vars['theme.border']}`,
  borderRadius: `calc(2 * ${vars['radius.md']})`,
  background: vars['theme.surface-raised'],
};

const actions: CSSProperties = { display: 'flex', justifyContent: 'flex-end' };

const disclaimer: CSSProperties = { margin: 0, textAlign: 'center', fontSize: vars['font.size.sm'], color: vars['theme.text-muted'] };

/** The question box: under the welcome, or docked under a conversation's answers; one muted line under it. */
export function QuestionBox({ prompt, onChange, pending, issue, onSubmit }: QuestionBoxProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Enter submits through the form's requestSubmit, which runs even while Ask is disabled
    if (pending) return;
    onSubmit();
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: vars['space.2'] }}>
      <form onSubmit={submit} aria-busy={pending} style={box}>
        <TextArea
          label="Your question"
          bare
          submitOnEnter
          value={prompt}
          onChange={onChange}
          isDisabled={pending}
          isInvalid={issue !== undefined}
          // Shown through ARIA only: native validation would mark the field invalid and the browser would then block
          // every later submit, so a corrected prompt could never be sent
          validationBehavior="aria"
          {...(issue !== undefined && { errorMessage: issue })}
        />
        <div style={actions}>
          <Button type="submit" isDisabled={pending}>
            Ask
          </Button>
        </div>
      </form>
      <p style={disclaimer}>Answers can be wrong. Check important figures.</p>
    </div>
  );
}
