import type { CSSProperties, ReactNode } from 'react';

/**
 * Props for `Welcome`.
 */
export interface WelcomeProps {
  /**
   * The page's `h1` greeting heading.
   * @example 'Good evening, Avery'
   */
  heading: string;

  /**
   * Optional alert or status element rendered directly under the greeting.
   */
  children?: ReactNode;
}

const HEADING_STYLE: CSSProperties = {
  margin: 0,
  textAlign: 'center',
};

/**
 * Displayed when no conversation is open: the centred greeting above the question box, the page's single `h1`,
 * and any alert below it.
 */
export function Welcome({ children, heading }: WelcomeProps) {
  return (
    <>
      <h1 style={HEADING_STYLE}>{heading}</h1>
      {children}
    </>
  );
}
