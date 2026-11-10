import { Link } from 'react-aria-components';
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
}

const navList = '[data-ds] .ds-nav-list';

// Links use react-aria's Link, so a page can route them on the client with RouterProvider. The current item takes
// the accent, as in Nocturne's navigation
export const navListCss = `${navList} { font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; }
${navList}-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: ${vars['space.1']}; }
${navList}-item { display: flex; align-items: center; justify-content: space-between; gap: ${vars['space.2']}; }
${navList}-link { flex: 1; padding: ${vars['space.2']}; border-radius: ${vars['radius.sm']}; color: inherit; text-decoration: none; }
${navList}-link[data-hovered] { background: color-mix(in srgb, ${vars['theme.text']} 7%, transparent); }
${navList}-link[aria-current='page'] { color: ${vars['theme.accent']}; font-weight: ${vars['font.weight.medium']}; text-decoration: underline; }
${focusRing(`${navList}-link`)}
${preferences(`${navList}-link`)}`;

export function NavList({ label, items }: NavListProps) {
  useStyles('nav-list', navListCss);
  return (
    <nav aria-label={label} className="ds-nav-list">
      <ul className="ds-nav-list-items">
        {items.map((item) => (
          <li key={item.id} className="ds-nav-list-item">
            <Link href={item.href} {...(item.current && { 'aria-current': 'page' })} className="ds-nav-list-link">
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
