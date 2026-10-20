import { useEffect } from 'react';

export const SITE_NAME = 'Capstone';

/** Names the current view in the page title. */
export function useDocumentTitle(view: string): void {
  useEffect(() => {
    document.title = `${view} · ${SITE_NAME}`;
  }, [view]);
}
