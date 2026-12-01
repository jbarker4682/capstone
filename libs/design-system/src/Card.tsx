import { useId, type ReactNode } from 'react';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

// Parts follow Nocturne's card (kicker, title, body, meta); colours and spacing stay on our tokens until the
// Storybook spec maps Nocturne's (spec 011 Phase 2 group 3). The card sits on `surface`, not `surface-raised`, so it
// stands apart inside a raised block (a chat's answer), the border marking its edge: muted kicker and meta text is
// 5.00:1 on the light surface and 4.62:1 on the light raised surface, both over WCAG 1.4.3's 4.5:1
export interface CardProps {
  title: string;
  /** Heading level of the title in the page outline. Default 3. */
  level?: 2 | 3 | 4;
  /** A short label above the title. */
  kicker?: string;
  /** The body; its children stack `space.3` apart, so controls placed in it never touch. */
  children: ReactNode;
  /** A muted line under the body, e.g. when the data is from. */
  meta?: ReactNode;
}

const card = '[data-ds] .ds-card';

export const cardCss = `${card} { display: flex; flex-direction: column; gap: ${vars['space.2']}; padding: ${vars['space.3']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; background: ${vars['theme.surface']}; color: ${vars['theme.text']}; font-family: ${vars['font.family.sans']}; }
${card}-kicker { margin: 0; font-size: ${vars['font.size.sm']}; letter-spacing: 0.08em; text-transform: uppercase; color: ${vars['theme.text-muted']}; }
${card}-title { margin: 0; font-size: ${vars['font.size.md']}; font-weight: ${vars['font.weight.medium']}; }
${card}-body { display: flex; flex-direction: column; gap: ${vars['space.3']}; }
${card}-meta { font-size: ${vars['font.size.sm']}; color: ${vars['theme.text-muted']}; }`;

export function Card({ title, level = 3, kicker, children, meta }: CardProps) {
  useStyles('card', cardCss);
  const titleId = useId();
  const Heading = level === 2 ? 'h2' : level === 4 ? 'h4' : 'h3';
  return (
    // An article named by its title, not a region: a page can show many cards with one title (a chat's answers), and
    // landmarks are for the page's own areas, each named once (axe landmark-unique; spec 012 Phase 8)
    <article aria-labelledby={titleId} className="ds-card">
      {kicker && <p className="ds-card-kicker">{kicker}</p>}
      <Heading id={titleId} className="ds-card-title">
        {title}
      </Heading>
      <div className="ds-card-body">{children}</div>
      {meta && <div className="ds-card-meta">{meta}</div>}
    </article>
  );
}
