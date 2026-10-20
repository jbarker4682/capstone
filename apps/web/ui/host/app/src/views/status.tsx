import { useDocumentTitle } from './title.ts';

export function SitePending() {
  return (
    <main>
      <p role="status">Loading site…</p>
    </main>
  );
}

export function EntryPending({ name }: { name: string }) {
  useDocumentTitle(name);
  return <p role="status">Loading {name}…</p>;
}
