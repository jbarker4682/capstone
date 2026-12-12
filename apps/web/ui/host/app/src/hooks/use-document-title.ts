import { useEffect } from 'react';

const SITE_NAME = 'Capstone';

/**
 * Sets `document.title` to identify the active host view inside the Capstone workspace.
 */
export function useDocumentTitle(view: string): void {
  useEffect(() => {
    document.title = `${view} · ${SITE_NAME}`;
  }, [view]);
}
