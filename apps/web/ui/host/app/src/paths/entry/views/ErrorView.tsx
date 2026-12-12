import { getRouteApi, useRouter, type ErrorComponentProps } from '@tanstack/react-router';

import { EntryError } from '../../../views/errors.tsx';
import { useEntryAtPath } from '../use-entry-at-path.ts';

const rootRouteApi = getRouteApi('__root__');

/**
 * Error view for a failed micro-frontend load or fatal mount error, with retry cache invalidation.
 */
export function ErrorView({ error, reset }: ErrorComponentProps) {
  const entry = useEntryAtPath();
  const router = useRouter();
  const { loader } = rootRouteApi.useRouteContext();

  const retry = () => {
    if (entry) {
      loader.invalidate(entry.id);
    }

    reset();
    void router.invalidate();
  };

  return (
    <EntryError
      error={error}
      name={entry?.name ?? 'This page'}
      onRetry={retry}
    />
  );
}
