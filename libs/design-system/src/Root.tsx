import { useState, type ReactNode } from 'react';
import { UNSAFE_PortalProvider } from 'react-aria';
import { tokensCss, vars } from './generated/tokens.ts';
import { scopeAttr, useStyles } from './styles.ts';

export type Theme = 'light' | 'dark';

// The micro-frontend paints its own area in its theme, so a dark root on a light shell stays legible
export const rootCss = `[data-ds] { background: ${vars['theme.surface']}; color: ${vars['theme.text']}; font-family: ${vars['font.family.sans']}; }`;

export interface DesignSystemRootProps {
  /** Omit to follow the user's color-scheme preference. */
  theme?: Theme | undefined;
  children: ReactNode;
}

// Outermost element of a micro-frontend: token scope, theme, and a portal target inside the
// container so popovers keep the tokens and are cleaned up with it
export function DesignSystemRoot({ theme, children }: DesignSystemRootProps) {
  useStyles('tokens', tokensCss);
  useStyles('root', rootCss);
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  return (
    <div {...scopeAttr} data-ds-theme={theme}>
      <UNSAFE_PortalProvider getContainer={() => portal}>{children}</UNSAFE_PortalProvider>
      <div ref={setPortal} data-ds-portal="" />
    </div>
  );
}
