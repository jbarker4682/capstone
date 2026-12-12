import { Page } from 'design-system';
import { useDocumentTitle } from '../hooks/use-document-title.ts';

export function SitePending() {
  return (
    <main>
      <p role="status">Loading site…</p>
    </main>
  );
}

export function EntryPending({ name }: { name: string }) {
  useDocumentTitle(name);
  return (
    <Page>
      <p role="status">Loading {name}…</p>
    </Page>
  );
}
