import { getRouteApi } from '@tanstack/react-router';
import type { ReactElement } from 'react';

import { Slot } from '../../../components/Slot/Slot.tsx';
import { EMPTY_CONFIG } from '../../../constants.ts';
import { useDocumentTitle } from '../../../hooks/use-document-title.ts';

const entryRouteApi = getRouteApi('/capstone/$');

/**
 * Mounts the matched micro-frontend inside `<Slot />` and updates the document title.
 */
// The declared return type keeps entryRoute's loader data from depending on its own component's inferred type
export function EntryView(): ReactElement | null {
  const {
    basePath,
    entry: { config = EMPTY_CONFIG, id, name },
    module,
    onUnauthorized,
    path,
  } = entryRouteApi.useLoaderData();

  useDocumentTitle(name);

  return module !== undefined
    ? (
        // The micro-frontend renders its page's one h1 (micro-frontend contract)
        <Slot
          basePath={basePath}
          config={config}
          key={id}
          module={module}
          name={name}
          path={path}
          {...(onUnauthorized !== undefined && { onUnauthorized })}
        />
      )
    : null;
}
