import { useInsertionEffect } from 'react';

import { acquireStyle } from '../functions/acquire-style.ts';
import { releaseStyle } from '../functions/release-style.ts';

/**
 * Registers a style sheet while the calling component is mounted, once per `id` however many components use it: added
 * on render, removed when the last user unmounts (React runs every cleanup on `root.unmount()`, including lazily loaded
 * and portalled components). Write its selectors under `[data-ds]` (e.g. `[data-ds] .my-area`): they are scoped to this
 * bundle's design-system roots, so a page's sheet never styles another micro-frontend. Values come from `vars`, as in
 * the components' own sheets.
 */
export function useStyles(id: string, css: string): void {
  useInsertionEffect(() => {
    acquireStyle(id, css);
    return () => releaseStyle(id);
  }, [id, css]);
}
