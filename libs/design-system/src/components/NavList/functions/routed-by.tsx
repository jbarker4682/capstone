import type { MouseEvent } from 'react';
import { mergeProps } from 'react-aria';
import type { LinkProps } from 'react-aria-components';
import { plainClick } from './plain-click.ts';

// react-aria's way to hand a link to a client-side router (react-aria.adobe.com Link.md: "use the render prop");
// the anchor keeps every prop react-aria gives it, plus a click handler that routes a plain click
export function routedBy(href: string, onNavigate: (href: string) => void): NonNullable<LinkProps['render']> {
  // The link text is rendered as the anchor's own content, so it is visibly its accessible name (jsx-a11y)
  return ({ children, ...props }) => (
    <a
      {...mergeProps(props, {
        onClick: (event: MouseEvent<HTMLAnchorElement>) => {
          if (!plainClick(event)) {
            return;
          }

          event.preventDefault();
          onNavigate(href);
        },
      })}
    >
      {children}
    </a>
  );
}
