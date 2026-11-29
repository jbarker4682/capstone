import { Button, vars } from 'design-system';
import type { ReactNode } from 'react';
import { CHAT_COLUMN } from '../../chat-layout.ts';

export interface WelcomeProps {
  /** The page's h1, e.g. "Good evening, Avery". */
  heading: string;
  /** Questions to start with, from the app (the page names no data of its own). */
  suggestions: readonly string[];
  /** Sends a suggestion as the question. */
  onAsk: (question: string) => void;
  /** A turn is running: the suggestions wait for it. */
  pending: boolean;
  /** The question box, and any alert above it. */
  children: ReactNode;
}

/** No conversation open: a centred greeting, the question box and the suggested questions. */
export function Welcome({ heading, suggestions, onAsk, pending, children }: WelcomeProps) {
  return (
    // Starts from its content's height: on a full-height window it shrinks and scrolls on its own, and stacked on a
    // small one it keeps that height; auto margins centre the column without cutting off its top
    <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', display: 'flex', padding: vars['space.4'] }}>
      <div style={{ ...CHAT_COLUMN, marginBlock: 'auto', display: 'flex', flexDirection: 'column', gap: vars['space.4'] }}>
        <h1 style={{ margin: 0, textAlign: 'center' }}>{heading}</h1>
        {children}
        {suggestions.length > 0 && (
          <ul aria-label="Suggested questions" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: vars['space.2'] }}>
            {suggestions.map((suggestion) => (
              <li key={suggestion}>
                <Button variant="secondary" isDisabled={pending} onPress={() => onAsk(suggestion)}>
                  {suggestion}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
