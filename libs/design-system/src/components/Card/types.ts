import type { ReactNode } from 'react';

// Parts follow Nocturne's card (kicker, title, body, meta); colours and spacing stay on our tokens until the
// Storybook spec maps Nocturne's (spec 011 Phase 2 group 3). The card sits on `surface`, not `surface-raised`, so it
// stands apart inside a raised block (a chat's answer), the border marking its edge: muted kicker and meta text is
// 5.00:1 on the light surface and 4.62:1 on the light raised surface, both over WCAG 1.4.3's 4.5:1
export interface CardProps {
  /**
   * The card body; its children stack `space.3` apart so controls placed in it never touch.
   */
  children: ReactNode;

  /**
   * The visible heading text that names the card article.
   * @example 'Monthly spending'
   */
  title: string;

  /**
   * A short uppercase label rendered above the title.
   * @example 'Summary'
   */
  kicker?: string;

  /**
   * Heading level of the title in the page outline.
   * Defaults to `3`.
   * @example 2
   */
  level?: 2 | 3 | 4;

  /**
   * A muted metadata line rendered beneath the body, such as when the data was captured.
   */
  meta?: ReactNode;
}
