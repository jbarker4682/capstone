import type { LinkProps } from 'react-aria-components';

// react-aria's Link takes both: LinkProps extends HoverEvents and FocusableProps
export function preloadOn(href: string, onPreload: (href: string) => void): Pick<LinkProps, 'onHoverStart' | 'onFocus'> {
  return { onHoverStart: () => onPreload(href), onFocus: () => onPreload(href) };
}
