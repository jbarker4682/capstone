import { Button, vars } from 'design-system';
import type { ReactNode } from 'react';

export interface WelcomeProps {
  /** The page's h1, e.g. "Good evening, Avery". */
  heading: string;
  /** Any alert under the greeting. */
  children?: ReactNode;
}

/** No conversation open: the centred greeting above the question box, the page's one h1, and any alert under it. */
export function Welcome({ heading, children }: WelcomeProps) {
  return (
    <>
      <h1 style={{ margin: 0, textAlign: 'center' }}>{heading}</h1>
      {children}
    </>
  );
}

export interface SuggestedQuestionsProps {
  /** Questions to start with, from the app (the page names no data of its own). */
  suggestions: readonly string[];
  /** Sends a suggestion as the question. */
  onAsk: (question: string) => void;
  /** A turn is running: the suggestions wait for it. */
  pending: boolean;
}

/** The welcome's suggested questions under the question box, each a button that sends it; nothing when there are none. */
export function SuggestedQuestions({ suggestions, onAsk, pending }: SuggestedQuestionsProps) {
  if (suggestions.length === 0) return null;
  return (
    <ul aria-label="Suggested questions" style={{ listStyle: 'none', margin: 0, padding: 0, paddingBlockEnd: vars['space.4'], display: 'flex', flexDirection: 'column', gap: vars['space.3'] }}>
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
