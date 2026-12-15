import { useId } from 'react';
import { Link } from 'react-aria-components';
import { preloadOn } from '../../functions/preload-on.ts';
import { routedBy } from '../../functions/routed-by.tsx';
import { ItemAction } from '../ItemAction/ItemAction.tsx';
import type { ItemProps } from './types.ts';

// A description sits after the link, outside it, so the link's name stays its label; the link reads it through
// aria-describedby, and aria-hidden keeps it from being read a second time as the list's text (a reference still reads
// a hidden element)
export function Item({ item, onNavigate, onPreload }: ItemProps) {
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
