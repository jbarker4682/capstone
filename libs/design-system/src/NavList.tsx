import type { MouseEvent } from 'react';
import { mergeProps } from 'react-aria';
import { Link, type LinkProps } from 'react-aria-components';
import { Button } from './Button.tsx';
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface NavListItem {
  id: string;
  href: string;
  label: string;
  /** The page being shown; marked with aria-current. */
  current?: boolean;
  /** One button per item, e.g. delete; its name includes the item's label. */
  action?: { label: string; onPress(): void };
}

export interface NavListProps {
  /** The navigation landmark's name, e.g. "Conversations". */
  label: string;
  items: NavListItem[];
  /**
   * Follows a link inside the page instead of loading it (a client-side route). Only a plain primary click is handed
   * over; a click with a modifier key (a new tab or window) stays the browser's.
   */
  onNavigate?(href: string): void;
}

const navList = '[data-ds] .ds-nav-list';

// Links use react-aria's Link; a page routes them on the client with onNavigate. The current item takes the accent,
// as in Nocturne's navigation
export const navListCss = `${navList} { font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; }
${navList}-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: ${vars['space.1']}; }
${navList}-item { display: flex; align-items: center; justify-content: space-between; gap: ${vars['space.2']}; }
${navList}-link { flex: 1; padding: ${vars['space.2']}; border-radius: ${vars['radius.sm']}; color: inherit; text-decoration: none; }
${navList}-link[data-hovered] { background: color-mix(in srgb, ${vars['theme.text']} 7%, transparent); }
${navList}-link[aria-current='page'] { color: ${vars['theme.accent']}; font-weight: ${vars['font.weight.medium']}; text-decoration: underline; }
${focusRing(`${navList}-link`)}
${preferences(`${navList}-link`)}`;

const plainClick = (event: MouseEvent<HTMLAnchorElement>): boolean =>
  event.button === 0 && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

// react-aria's way to hand a link to a client-side router (react-aria.adobe.com Link.md: "use the render prop");
// the anchor keeps every prop react-aria gives it, plus a click handler that routes a plain click
function routedBy(href: string, onNavigate: (href: string) => void): NonNullable<LinkProps['render']> {
  // The link text is rendered as the anchor's own content, so it is visibly its accessible name (jsx-a11y)
  return ({ children, ...props }) => (
    <a
      {...mergeProps(props, {
        onClick: (event: MouseEvent<HTMLAnchorElement>) => {
          if (!plainClick(event)) return;
          event.preventDefault();
          onNavigate(href);
        },
      })}
    >
      {children}
    </a>
  );
}

export function NavList({ label, items, onNavigate }: NavListProps) {
  useStyles('nav-list', navListCss);
  return (
    <nav aria-label={label} className="ds-nav-list">
      <ul className="ds-nav-list-items">
        {items.map((item) => (
          <li key={item.id} className="ds-nav-list-item">
            <Link
              href={item.href}
              {...(item.current && { 'aria-current': 'page' })}
              {...(onNavigate !== undefined && { render: routedBy(item.href, onNavigate) })}
              className="ds-nav-list-link"
            >
              {item.label}
            </Link>
            {item.action && (
              <Button variant="secondary" aria-label={`${item.action.label} ${item.label}`} onPress={item.action.onPress}>
                {item.action.label}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
