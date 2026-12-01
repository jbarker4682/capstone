import { useState, type ReactNode } from 'react';
import { UNSAFE_PortalProvider } from 'react-aria';
import { vars } from './generated/tokens.ts';
import { usePageDesignSystem } from './page-design-system.ts';
import { scopeAttr, useStyles } from './styles.ts';
import { designSystems, type DesignSystemKey } from './systems.ts';

export type Theme = 'light' | 'dark';

// The smallest window height a page fills; below it the page scrolls as a whole
const FULL_HEIGHT_MIN_HEIGHT = '30rem';

/**
 * The window size at which a page fills the screen and scrolls its areas on their own. Below it (a phone, or 400%
 * zoom) the page stacks and scrolls as a whole, so content never needs scrolling in two directions (WCAG 1.4.10).
 */
export const fullHeight = `(min-width: 40rem) and (min-height: ${FULL_HEIGHT_MIN_HEIGHT})`;

/** A window too short to fill, whatever its width: the height half of `fullHeight`, negated. */
export const shortWindow = `(height < ${FULL_HEIGHT_MIN_HEIGHT})`;

// The micro-frontend paints its own area in its theme, so a dark root on a light shell stays legible. The reset stays
// inside the root's scope, so one micro-frontend never restyles another
export const rootCss = `[data-ds] { background: ${vars['theme.surface']}; color: ${vars['theme.text']}; font-family: ${vars['font.family.sans']}; line-height: 1.5; }
[data-ds], [data-ds] *, [data-ds] *::before, [data-ds] *::after { box-sizing: border-box; }
[data-ds] a { color: ${vars['theme.accent']}; text-underline-offset: 0.15em; }
@media ${fullHeight} { [data-ds][data-ds-fill] { flex: 1; min-height: 0; display: flex; flex-direction: column; } }`;

// The one global rule: only the page's outermost root (the host) owns the body. On a large enough window it is
// exactly the window's height, a column whose areas scroll on their own; below that it grows and the page scrolls
export const documentCss = `body { margin: 0; }
[data-ds][data-ds-page] { min-height: 100dvh; }
@media ${fullHeight} { [data-ds][data-ds-page] { height: 100dvh; display: flex; flex-direction: column; } }`;

export interface DesignSystemRootProps {
  /** Omit to follow the user's color-scheme preference. */
  theme?: Theme | undefined;
  /** Pins one option; omit to follow the page's choice (`setPageDesignSystem`), or the default when there is none. */
  system?: DesignSystemKey | undefined;
  /** The page's outermost root (the host): fills the viewport and removes the body margin. */
  page?: boolean | undefined;
  /**
   * A micro-frontend's root that fills the space the host gives it (the micro-frontend contract), so its own areas
   * can scroll on their own; without it the root grows with its content.
   */
  fill?: boolean | undefined;
  children: ReactNode;
}

function DocumentStyles() {
  useStyles('document', documentCss);
  return null;
}

// Outermost element of a micro-frontend: token scope, option, theme, and a portal target inside the container so
// popovers keep the tokens and are cleaned up with it
export function DesignSystemRoot({ theme, system, page = false, fill = false, children }: DesignSystemRootProps) {
  const followed = usePageDesignSystem();
  const key = system ?? followed;
  useStyles(`tokens:${key}`, designSystems[key].tokensCss);
  useStyles('root', rootCss);
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  return (
    <div {...scopeAttr} data-ds-system={key} data-ds-theme={theme} {...(page && { 'data-ds-page': '' })} {...(fill && { 'data-ds-fill': '' })}>
      {page && <DocumentStyles />}
      <UNSAFE_PortalProvider getContainer={() => portal}>{children}</UNSAFE_PortalProvider>
      <div ref={setPortal} data-ds-portal="" />
    </div>
  );
}
