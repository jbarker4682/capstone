import type { ReactNode } from 'react';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface PageProps {
  children: ReactNode;
}

const pageCss =`[data-ds] .ds-page { width: 100%; max-width: ${vars['layout.page-width']}; margin-inline: auto; padding: ${vars['space.4']}; }`;

// Keeps line lengths readable on wide screens; narrower screens use the full width with the same padding. The
// padding above and below is the space the host's main used to give every page (micro-frontend contract, #325)
export function Page({ children }: PageProps) {
  useStyles('page', pageCss);
  return <div className="ds-page">{children}</div>;
}
