import { getRouteApi, useRouter, type ErrorComponentProps } from '@tanstack/react-router';

import { EntryError } from '../../../views/errors.tsx';
import { useRemoteAtPath } from '../use-remote-at-path.ts';

const rootRouteApi = getRouteApi('__root__');

/**
 * Error view for a failed remote micro-frontend load or fatal mount error, with retry cache
 * invalidation.
 */
export function ErrorView({ error, reset }: ErrorComponentProps) {
  const remote = useRemoteAtPath();
  const router = useRouter();
  const { loader } = rootRouteApi.useRouteContext();

  const retry = () => {
    if (remote) {
      loader.invalidate(remote.id);
    }

    reset();
    void router.invalidate();
  };

  return (
    <EntryError
      error={error}
      name={remote?.name ?? 'This page'}
      onRetry={retry}
    />
  );
}
