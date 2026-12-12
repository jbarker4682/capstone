import { EntryPending } from '../../../views/status.tsx';
import { useEntryAtPath } from '../use-entry-at-path.ts';

/**
 * Loading view displayed while a micro-frontend manifest and bundle are fetched.
 */
export function PendingView() {
  const name = useEntryAtPath()?.name ?? 'page';

  return <EntryPending name={name} />;
}
