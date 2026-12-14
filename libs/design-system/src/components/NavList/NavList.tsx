import { useStyles } from '../../hooks/use-styles.ts';
import { Item } from './components/Item/Item.tsx';
import { NAV_LIST_CSS } from './styles.ts';
import type { NavListProps } from './types.ts';

export function NavList({ label, items, orientation = 'vertical', onNavigate, onPreload }: NavListProps) {
  useStyles('nav-list', NAV_LIST_CSS);

  return (
    <nav aria-label={label} className={`ds-nav-list ds-nav-list--${orientation}`}>
      <ul className="ds-nav-list-items">
        {items.map((item) => (
          <Item
            key={item.id}
            item={item}
            {...(onNavigate !== undefined && { onNavigate })}
            {...(onPreload !== undefined && { onPreload })}
          />
        ))}
      </ul>
    </nav>
  );
}
