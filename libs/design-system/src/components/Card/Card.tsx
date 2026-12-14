import { useId } from 'react';
import { useStyles } from '../../hooks/use-styles.ts';
import { headingTagOf } from './functions/heading-tag-of.ts';
import { CARD_CSS } from './styles.ts';
import type { CardProps } from './types.ts';

export function Card({ title, level = 3, kicker, children, meta }: CardProps) {
  useStyles('card', CARD_CSS);
  const titleId = useId();
  const Heading = headingTagOf(level);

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
