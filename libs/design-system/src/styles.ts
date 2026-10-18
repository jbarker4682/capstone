import { useInsertionEffect } from 'react';

// One scope per module instance (one per micro-frontend bundle): two bundles, even of different
// design-system versions, never share selectors or style elements
const instance = crypto.randomUUID().slice(0, 8);

export const scope = `[data-ds="${instance}"]`;
export const scopeAttr = { 'data-ds': instance } as const;

interface Sheet {
  element: HTMLStyleElement;
  users: number;
}

const sheets = new Map<string, Sheet>();

export function scoped(css: string): string {
  return css.replaceAll('[data-ds]', scope);
}

export function acquireStyle(id: string, css: string): void {
  const sheet = sheets.get(id);
  if (sheet) {
    sheet.users += 1;
    return;
  }
  const element = document.createElement('style');
  element.dataset['dsStyle'] = `${instance}:${id}`;
  element.textContent = scoped(css);
  document.head.append(element);
  sheets.set(id, { element, users: 1 });
}

export function releaseStyle(id: string): void {
  const sheet = sheets.get(id);
  if (!sheet) return;
  sheet.users -= 1;
  if (sheet.users > 0) return;
  sheet.element.remove();
  sheets.delete(id);
}

// Added on render, removed when the last component using it unmounts (React runs every cleanup on
// `root.unmount()`, including lazily loaded and portalled components)
export function useStyles(id: string, css: string): void {
  useInsertionEffect(() => {
    acquireStyle(id, css);
    return () => releaseStyle(id);
  }, [id, css]);
}
