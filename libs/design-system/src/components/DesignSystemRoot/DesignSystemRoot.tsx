import { useState } from 'react';
import { UNSAFE_PortalProvider } from 'react-aria';
import { DESIGN_SYSTEMS, SCOPE_ATTR } from '../../constants.ts';
import { usePageDesignSystem } from '../../hooks/use-page-design-system.ts';
import { useStyles } from '../../hooks/use-styles.ts';
import { DocumentStyles } from './components/DocumentStyles/DocumentStyles.tsx';
import { ROOT_CSS } from './styles.ts';
import type { DesignSystemRootProps } from './types.ts';

// Outermost element of a micro-frontend: token scope, option, theme, and a portal target inside the container so
// popovers keep the tokens and are cleaned up with it
export function DesignSystemRoot({ theme, system, page = false, fill = false, children }: DesignSystemRootProps) {
  const followed = usePageDesignSystem();
  const key = system ?? followed;

  useStyles(`tokens:${key}`, DESIGN_SYSTEMS[key].tokensCss);
  useStyles('root', ROOT_CSS);

  const [portal, setPortal] = useState<HTMLElement | null>(null);

  return (
    <div
      {...SCOPE_ATTR}
      data-ds-system={key}
      data-ds-theme={theme}
      {...(page && { 'data-ds-page': '' })}
      {...(fill && { 'data-ds-fill': '' })}
    >
      {page && <DocumentStyles />}
      <UNSAFE_PortalProvider getContainer={() => portal}>{children}</UNSAFE_PortalProvider>
      <div ref={setPortal} data-ds-portal="" />
    </div>
  );
}
