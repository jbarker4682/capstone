import { Button, defaultDesignSystem, DesignSystemRoot } from 'design-system';
import { useDocumentTitle } from '../hooks/use-document-title.ts';

// The session is kept: the check is read once per page load, so Try again reloads the page (Phase 4 plan D6).
// Pinned to the default design system: it shows before sign-in, where no choice applies (owner, 2026-11-25)
export function SignInUnavailable({ onRetry }: { onRetry: () => void }) {
  useDocumentTitle('Sign-in unavailable');
  return (
    <DesignSystemRoot system={defaultDesignSystem} page>
      <main>
        <h1>Sign-in unavailable</h1>
        <p role="alert">Sign-in is unavailable right now.</p>
        <Button onPress={onRetry}>Try again</Button>
      </main>
    </DesignSystemRoot>
  );
}
