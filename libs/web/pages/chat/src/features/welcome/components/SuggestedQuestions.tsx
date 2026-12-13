import { Button, vars } from 'design-system';
import type { CSSProperties } from 'react';

/**
 * Props for `SuggestedQuestions`.
 */
export interface SuggestedQuestionsProps {
  /**
   * Whether a turn is currently running; disables suggestion buttons while pending.
   */
  pending: boolean;

  /**
   * Starter questions supplied by the app (the page names no domain data of its own).
   * @example ['Show my recent invoices']
   */
  suggestions: readonly string[];

  /**
   * Sends a selected suggestion as the next question.
   */
  onAsk: (question: string) => void;
}

const LIST_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: vars['space.3'],
  listStyle: 'none',
  margin: 0,
  padding: 0,
  paddingBlockEnd: vars['space.4'],
};

/**
 * Starter questions shown under the question box on the welcome screen, each as a button that submits it.
 * Renders nothing when the list is empty.
 */
export function SuggestedQuestions({ onAsk, pending, suggestions }: SuggestedQuestionsProps) {
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <ul aria-label="Suggested questions" style={LIST_STYLE}>
      {suggestions.map((suggestion) => (
        <li key={suggestion}>
          <Button variant="secondary" isDisabled={pending} onPress={() => onAsk(suggestion)}>
            {suggestion}
          </Button>
        </li>
      ))}
    </ul>
  );
}
