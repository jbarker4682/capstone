import type { ReactNode } from 'react';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface PageProps {
  children: ReactNode;
}

const pageCss =`[data-ds] .ds-page { width: 100%; max-width: ${vars['layout.page-width']}; margin-inline: auto; padding-inline: ${vars['space.4']}; }`;

// Keeps line lengths readable on wide screens; narrower screens use the full width with the same inline padding
export function Page({ children }: PageProps) {
  useStyles('page', pageCss);
  return <div className="ds-page">{children}</div>;
}
