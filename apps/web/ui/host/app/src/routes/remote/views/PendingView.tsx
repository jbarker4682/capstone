import { EntryPending } from '../../../views/status.tsx';
import { useRemoteAtPath } from '../use-remote-at-path.ts';

/**
 * Loading view displayed while a remote micro-frontend manifest and bundle are fetched.
 */
export function PendingView() {
  const name = useRemoteAtPath()?.name ?? 'page';

  return <EntryPending name={name} />;
}
