import { getRouteApi } from '@tanstack/react-router';
import type { ReactElement } from 'react';

import { Slot } from '../../../components/Slot/Slot.tsx';
import { EMPTY_CONFIG } from '../../../constants.ts';
import { useDocumentTitle } from '../../../hooks/use-document-title.ts';

const remoteRouteApi = getRouteApi('/capstone/$');

/**
 * Mounts the matched remote micro-frontend inside `<Slot />` and updates the document title.
 */
// The declared return type keeps remoteRoute's loader data from depending on its own component's inferred type
export function RemoteView(): ReactElement | null {
  const {
    basePath,
    module,
    onUnauthorized,
    path,
    remote: { config = EMPTY_CONFIG, id, name },
  } = remoteRouteApi.useLoaderData();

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
