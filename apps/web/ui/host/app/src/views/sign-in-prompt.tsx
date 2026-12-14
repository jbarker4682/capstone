import { Button, defaultDesignSystem, DesignSystemRoot } from 'design-system';
import { useDocumentTitle } from '../hooks/use-document-title.ts';

export interface SignInPromptProps {
  /** Why the sign-in did not finish. */
  problem?: string;
  onSignIn: () => void;
}

// Shown only after a sign-in return that failed (Phase 4 plan D8): with no session the host goes straight to the
// sign-in page instead. Replaces the whole frame: no navigation and no micro-frontend until someone is signed in.
// Pinned to the default design system: it shows before sign-in, where no choice applies (owner, 2026-11-25)
export function SignInPrompt({ problem, onSignIn }: SignInPromptProps) {
  useDocumentTitle('Sign in');
  return (
    <DesignSystemRoot system={defaultDesignSystem} page>
      <main>
        <h1>Sign-in did not finish</h1>
        {problem && <p role="alert">{problem}</p>}
        <Button onPress={onSignIn}>Sign in</Button>
      </main>
    </DesignSystemRoot>
  );
}
