import type { MouseEvent, ReactNode } from 'react';
import { mergeProps } from 'react-aria';
import { Button as AriaButton, Link, type LinkProps } from 'react-aria-components';
import { Button } from './Button.tsx';
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { fullHeight } from './Root.tsx';
import { useStyles } from './styles.ts';

export interface NavListItem {
  id: string;
  href: string;
  label: string;
  /** The page being shown; marked with aria-current. */
  current?: boolean;
  /**
   * One button per item, e.g. delete; its name includes the item's label. With an icon, the button shows only the
   * icon, and on a screen with hover it appears when the item is hovered or holds focus.
   */
  action?: { label: string; onPress: () => void; icon?: ReactNode; isDisabled?: boolean };
}

export interface NavListProps {
  /** The navigation landmark's name, e.g. "Conversations". */
  label: string;
  items: NavListItem[];
  /** `horizontal`: one row of tab-style links that wraps on a narrow screen, the current one underlined. */
  orientation?: 'vertical' | 'horizontal';
  /**
   * Follows a link inside the page instead of loading it (a client-side route). Only a plain primary click is handed
   * over; a click with a modifier key (a new tab or window) stays the browser's.
   */
  onNavigate?(href: string): void;
  /** Starts loading a link's page when it is hovered or focused (a client-side router's preload). */
  onPreload?: (href: string) => void;
}

const navList = '[data-ds] .ds-nav-list';

// Links use react-aria's Link; a page routes them on the client with onNavigate. The current item takes the accent,
// as in Nocturne's navigation. A vertical item is its own raised block, at least 44px tall; the current one has an
// accent border and tint (the selected table row's 12%) and a medium weight, so it is not shown by colour alone
// (WCAG 1.4.1), and keeps its tint while hovered. On a full-height window a vertical item keeps to one line, cut with an
// ellipsis (its label's title shows the full text on hover, and the link's accessible name is the full text); on a
// smaller one it wraps, so the whole label stays readable at 400% zoom
export const navListCss = `${navList} { font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; }
${navList}-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: ${vars['space.1']}; }
${navList}-item { display: flex; align-items: center; justify-content: space-between; gap: ${vars['space.2']}; }
${navList}-link { flex: 1; padding: ${vars['space.2']}; border-radius: ${vars['radius.sm']}; color: inherit; text-decoration: none; }
${navList}-link[aria-current='page'] { color: ${vars['theme.accent']}; font-weight: ${vars['font.weight.medium']}; text-decoration: underline; }
${navList}--vertical .ds-nav-list-items { gap: ${vars['space.2']}; }
${navList}--vertical .ds-nav-list-item { background: ${vars['theme.surface-raised']}; border: ${vars['border.width']} solid transparent; border-radius: ${vars['radius.md']}; }
${navList}--vertical .ds-nav-list-item:not([data-current]):hover { background: color-mix(in srgb, ${vars['theme.text']} 7%, ${vars['theme.surface-raised']}); }
${navList}--vertical .ds-nav-list-item[data-current] { border-color: ${vars['theme.accent']}; background: color-mix(in srgb, ${vars['theme.accent']} 12%, ${vars['theme.surface-raised']}); }
${navList}--vertical .ds-nav-list-link { display: flex; align-items: center; min-height: 2.75rem; padding: ${vars['space.2']} ${vars['space.3']}; text-align: start; }
${navList}--vertical .ds-nav-list-link[aria-current='page'] { color: ${vars['theme.text']}; text-decoration: none; }
${navList}--horizontal .ds-nav-list-link[data-hovered] { background: color-mix(in srgb, ${vars['theme.text']} 7%, transparent); }
${navList}--horizontal .ds-nav-list-items { flex-direction: row; flex-wrap: wrap; gap: ${vars['space.1']}; }
${navList}--horizontal .ds-nav-list-link { flex: none; display: inline-flex; align-items: center; min-height: 2.75rem; padding-inline: ${vars['space.3']}; border-radius: 0; border-bottom: calc(2 * ${vars['border.width']}) solid transparent; }
${navList}--horizontal .ds-nav-list-link[aria-current='page'] { text-decoration: none; border-bottom-color: ${vars['theme.accent']}; }
${navList}-action { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 2.75rem; height: 2.75rem; padding: 0; border: none; border-radius: ${vars['radius.sm']}; background: transparent; color: ${vars['theme.text-muted']}; cursor: pointer; }
${navList}-action[data-hovered] { background: color-mix(in srgb, ${vars['theme.text']} 7%, transparent); color: ${vars['theme.text']}; }
${navList}-action[data-disabled] { color: ${vars['theme.disabled']}; cursor: not-allowed; }
@media ${fullHeight} { ${navList}--vertical .ds-nav-list-link { min-width: 0; } ${navList}--vertical .ds-nav-list-label { display: block; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } }
@media (hover: hover) { ${navList}-action { opacity: 0; } ${navList}-item:hover .ds-nav-list-action, ${navList}-item:focus-within .ds-nav-list-action { opacity: 1; } }
${focusRing(`${navList}-link`)}
${focusRing(`${navList}-action`)}
${preferences(`${navList}-link`)}
${preferences(`${navList}-action`)}`;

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

function ItemAction({ action, itemLabel }: { action: NonNullable<NavListItem['action']>; itemLabel: string }) {
  const name = `${action.label} ${itemLabel}`;
  if (action.icon === undefined) {
    return (
      <Button variant="secondary" aria-label={name} onPress={action.onPress} {...(action.isDisabled && { isDisabled: true })}>
        {action.label}
      </Button>
    );
  }
  return (
    <AriaButton aria-label={name} onPress={action.onPress} {...(action.isDisabled && { isDisabled: true })} className="ds-nav-list-action">
      {action.icon}
    </AriaButton>
  );
}

// react-aria's Link takes both: LinkProps extends HoverEvents and FocusableProps
function preloadOn(href: string, onPreload: (href: string) => void): Pick<LinkProps, 'onHoverStart' | 'onFocus'> {
  return { onHoverStart: () => onPreload(href), onFocus: () => onPreload(href) };
}

export function NavList({ label, items, orientation = 'vertical', onNavigate, onPreload }: NavListProps) {
  useStyles('nav-list', navListCss);
  return (
    <nav aria-label={label} className={`ds-nav-list ds-nav-list--${orientation}`}>
      <ul className="ds-nav-list-items">
        {items.map((item) => (
          <li key={item.id} className="ds-nav-list-item" {...(item.current && { 'data-current': '' })}>
            <Link
              href={item.href}
              {...(item.current && { 'aria-current': 'page' })}
              {...(onNavigate !== undefined && { render: routedBy(item.href, onNavigate) })}
              {...(onPreload !== undefined && preloadOn(item.href, onPreload))}
              className="ds-nav-list-link"
            >
              {/* react-aria's LinkProps declares no title, so the label's own span carries it */}
              <span title={item.label} className="ds-nav-list-label">
                {item.label}
              </span>
            </Link>
            {item.action && <ItemAction action={item.action} itemLabel={item.label} />}
          </li>
        ))}
      </ul>
    </nav>
  );
}
