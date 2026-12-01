import { useId, type MouseEvent, type ReactNode } from 'react';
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
  /**
   * A muted second line under the label, e.g. when the item was created. The link stays named by its label alone and
   * reads this as its description; the whole item, this line too, is the link's target.
   */
  description?: ReactNode;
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
// smaller one it wraps, so the whole label stays readable at 400% zoom. A described item is a grid: the link, its
// description under it, and the action beside both. The description sits outside the link, so the link's visible text
// is exactly its name (WCAG 2.5.3, axe label-content-name-mismatch), but the link's ::after covers the whole item under
// its content and the description lets the pointer through, so the whole item is the link's target, and its focus ring
// rings the whole item. The muted description takes the item's text colour on a tinted (hovered or current) item, where
// muted text falls under 4.5:1 (WCAG 1.4.3)
export const navListCss = `${navList} { font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; }
${navList}-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: ${vars['space.1']}; }
${navList}-item { display: flex; align-items: center; justify-content: space-between; gap: ${vars['space.2']}; }
${navList}-link { flex: 1; padding: ${vars['space.2']}; border-radius: ${vars['radius.sm']}; color: inherit; text-decoration: none; }
${navList}-link[aria-current='page'] { color: ${vars['theme.accent']}; font-weight: ${vars['font.weight.medium']}; text-decoration: underline; }
${navList}-item[data-described] { display: grid; grid-template-columns: minmax(0, 1fr); row-gap: 0; position: relative; isolation: isolate; }
${navList}-item[data-described] .ds-nav-list-link { grid-column: 1; grid-row: 1; min-height: 0; padding-block-end: 0; }
${navList}-item[data-described] .ds-nav-list-link::after { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: ${vars['radius.md']}; }
${navList}-item[data-described] > :not(.ds-nav-list-link, .ds-nav-list-description) { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
${navList}-description { grid-column: 1; grid-row: 2; padding: 0 ${vars['space.3']} ${vars['space.2']}; font-size: ${vars['font.size.sm']}; font-weight: ${vars['font.weight.regular']}; color: ${vars['theme.text-muted']}; pointer-events: none; }
${navList}-item:hover .ds-nav-list-description, ${navList}-item[data-current] .ds-nav-list-description, ${navList}-link[data-hovered] ~ .ds-nav-list-description { color: inherit; }
${navList}--vertical .ds-nav-list-items { gap: ${vars['space.3']}; }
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
${preferences(`${navList}-action`)}
${navList}-item[data-described] .ds-nav-list-link[data-focus-visible] { outline: none; }
${navList}-item[data-described] .ds-nav-list-link[data-focus-visible]::after { outline: ${vars['focus.width']} solid ${vars['theme.focus']}; outline-offset: ${vars['focus.width']}; }
@media (forced-colors: active) { ${navList}-item[data-described] .ds-nav-list-link[data-focus-visible]::after { outline-color: Highlight; } }`;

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

interface ItemProps extends Pick<NavListProps, 'onNavigate' | 'onPreload'> {
  item: NavListItem;
}

// A description sits after the link, outside it, so the link's name stays its label; the link reads it through
// aria-describedby, and aria-hidden keeps it from being read a second time as the list's text (a reference still reads
// a hidden element)
function Item({ item, onNavigate, onPreload }: ItemProps) {
  const descriptionId = useId();
  return (
    <li className="ds-nav-list-item" {...(item.current && { 'data-current': '' })} {...(item.description !== undefined && { 'data-described': '' })}>
      <Link
        href={item.href}
        {...(item.current && { 'aria-current': 'page' })}
        {...(item.description !== undefined && { 'aria-describedby': descriptionId })}
        {...(onNavigate !== undefined && { render: routedBy(item.href, onNavigate) })}
        {...(onPreload !== undefined && preloadOn(item.href, onPreload))}
        className="ds-nav-list-link"
      >
        {/* react-aria's LinkProps declares no title, so the label's own span carries it */}
        <span title={item.label} className="ds-nav-list-label">
          {item.label}
        </span>
      </Link>
      {item.description !== undefined && (
        <span id={descriptionId} aria-hidden="true" className="ds-nav-list-description">
          {item.description}
        </span>
      )}
      {item.action && <ItemAction action={item.action} itemLabel={item.label} />}
    </li>
  );
}

export function NavList({ label, items, orientation = 'vertical', onNavigate, onPreload }: NavListProps) {
  useStyles('nav-list', navListCss);
  return (
    <nav aria-label={label} className={`ds-nav-list ds-nav-list--${orientation}`}>
      <ul className="ds-nav-list-items">
        {items.map((item) => (
          <Item key={item.id} item={item} {...(onNavigate !== undefined && { onNavigate })} {...(onPreload !== undefined && { onPreload })} />
        ))}
      </ul>
    </nav>
  );
}
