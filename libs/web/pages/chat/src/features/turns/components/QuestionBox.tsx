import { Button, TextArea, vars } from 'design-system';
import type { CSSProperties, SubmitEvent } from 'react';
import type { Messages } from 'runtime-agnostic-chat-contracts';
import { useFormatMessage } from '../../a2ui/messages.ts';

/** The keys of the question box's text, scoped as the owner's i18n design has them (#239). */
export const questionBoxMessageKeys = {
  Components: {
    Chat: {
      QuestionBox: {
        Question: 'components.chat.questionBox.question',
        Ask: 'components.chat.questionBox.ask',
        Disclaimer: 'components.chat.questionBox.disclaimer',
      },
    },
  },
};

const KEYS = questionBoxMessageKeys.Components.Chat.QuestionBox;

/** Its `en-US` text: the field's name and placeholder, the send button, and the line under the box. */
export const questionBoxMessages: Messages = {
  [KEYS.Question]: 'Your question',
  [KEYS.Ask]: 'Ask',
  [KEYS.Disclaimer]: 'Answers can be wrong. Check important figures.',
};

export interface QuestionBoxProps {
  prompt: string;
  onChange: (prompt: string) => void;
  /** A turn is running: the box waits for it (one turn at a time). */
  pending: boolean;
  /** Why the last prompt was not sent, in plain words. */
  issue: string | undefined;
  onSubmit: () => void;
}

// One rounded, raised frame holding one row: the question takes the width and grows with its lines, and Ask sits beside
// it at the row's bottom end, so it stays by the last line as the text grows
const frame: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: vars['space.2'],
  padding: vars['space.2'],
  border: `${vars['border.width']} solid ${vars['theme.border']}`,
  borderRadius: `calc(2 * ${vars['radius.md']})`,
  background: vars['theme.surface-raised'],
};

// The field's share of the row; no minimum, so a long word scrolls inside the field rather than widening the box
const field: CSSProperties = { flex: '1 1 auto', minWidth: 0 };

const disclaimer: CSSProperties = { margin: 0, textAlign: 'center', fontSize: vars['font.size.sm'], color: vars['theme.text-muted'] };

/**
 * The question box: under the welcome's greeting, or docked under a conversation's answers; one muted line under it.
 * The field shows no label: its placeholder says what it takes, and the same words name it to assistive technology.
 */
export function QuestionBox({ prompt, onChange, pending, issue, onSubmit }: QuestionBoxProps) {
  const format = useFormatMessage();
  const question = format({ id: KEYS.Question });
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Enter submits through the form's requestSubmit, which runs even while Ask is disabled
    if (pending) {return;}
    onSubmit();
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: vars['space.2'] }}>
      <form onSubmit={submit} aria-busy={pending} style={frame}>
        <div style={field}>
          <TextArea
            label={question}
            hideLabel
            placeholder={question}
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
        </div>
        <Button type="submit" isDisabled={pending}>
          {format({ id: KEYS.Ask })}
        </Button>
      </form>
      <p style={disclaimer}>{format({ id: KEYS.Disclaimer })}</p>
    </div>
  );
}
