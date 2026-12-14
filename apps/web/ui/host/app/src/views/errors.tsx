import { Button, DesignSystemRoot, Page } from 'design-system';
import { useDocumentTitle } from '../hooks/use-document-title.ts';

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface EntryErrorProps {
  name: string;
  error: unknown;
  onRetry(): void;
}

export function EntryError({ name, error, onRetry }: EntryErrorProps) {
  useDocumentTitle(name);
  return (
    <Page>
      <div role="alert">
        <h1>{name} could not be shown</h1>
        <p>{reason(error)}</p>
        <Button onPress={onRetry}>Try again</Button>
      </div>
    </Page>
  );
}

// Replaces the whole frame (there is no registry to build navigation from), so it brings its own root and landmark
export function SiteError({ error }: { error: unknown }) {
  useDocumentTitle('Site unavailable');
  return (
    <DesignSystemRoot>
      <main>
        <div role="alert">
          <h1>The site could not be loaded</h1>
          <p>{reason(error)}</p>
          <Button onPress={() => window.location.reload()}>Reload</Button>
        </div>
      </main>
    </DesignSystemRoot>
  );
}
