import { createContext, useContext, useInsertionEffect } from 'react';

// Stand-in for design-system tokens: CSS variables scoped to the micro-frontend's container
export const tokens = { colorPrimary: '--ds-color-primary' } as const;
export const SCOPE = 'data-sample-web';

export const baseCss = `[${SCOPE}] { ${tokens.colorPrimary}: #0b5cad; }
[${SCOPE}] .greeting { color: var(${tokens.colorPrimary}); }`;

const StyleHost = createContext<Element | null>(null);
export const StyleProvider = StyleHost.Provider;

// style id → containers using it; a <style> stays while any mounted container still needs it
const users = new Map<string, Set<Element>>();
const elements = new Map<string, HTMLStyleElement>();

function addStyle(container: Element, id: string, css: string): void {
  let containers = users.get(id);
  if (!containers) {
    const element = document.createElement('style');
    element.dataset['mfe'] = id;
    element.textContent = css;
    document.head.append(element);
    elements.set(id, element);
    containers = new Set();
    users.set(id, containers);
  }
  containers.add(container);
}

// Styles are added on render (never at module evaluation) so a remount restores them
export function useStyles(id: string, css: string): void {
  const container = useContext(StyleHost);
  useInsertionEffect(() => {
    if (container) {addStyle(container, id, css);}
  }, [container, id, css]);
}

export function removeStyles(container: Element): void {
  for (const [id, containers] of users) {
    containers.delete(container);
    if (containers.size > 0) {continue;}
    elements.get(id)?.remove();
    elements.delete(id);
    users.delete(id);
  }
}
