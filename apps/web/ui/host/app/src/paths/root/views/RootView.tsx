import { getRouteApi, Outlet } from '@tanstack/react-router';
import { resolve } from 'federation-core';
import type { ReactElement } from 'react';

import { usePathname } from '../../../functions/use-pathname.ts';
import { Frame } from '../../../views/frame.tsx';
import { SignInPrompt } from '../../../views/sign-in-prompt.tsx';
import { SignInUnavailable } from '../../../views/sign-in-unavailable.tsx';
import { viewKey } from '../view-key.ts';

const rootRouteApi = getRouteApi('__root__');

/**
 * Root shell view that gates workspace chrome on the active session state before rendering `<Frame />`.
 */
// The declared return type keeps rootRoute's loader data from depending on its own component's inferred type
export function RootView(): ReactElement | null {
  const { overrides, registry, session, signIn } = rootRouteApi.useLoaderData();
  const pathname = usePathname();

  switch (session.state) {
    // The option has left for the sign-in page: no host UI before sign-in (Phase 4 plan D8)
    case 'leaving':
      return null;

    case 'signed-out':
      return (
        <SignInPrompt
          {...(session.problem !== undefined && { problem: session.problem })}
          onSignIn={() => {
            void signIn.signIn();
          }}
        />
      );

    case 'unavailable':
      return (
        <SignInUnavailable
          onRetry={() => {
            window.location.reload();
          }}
        />
      );

    case 'signed-in':
    case 'open': {
      // The option gives the name menu, so the frame shows whatever choices it has (AGENTS.md 0.0)
      const account = session.state === 'signed-in'
        ? {
            menu: signIn.accountMenu(session.person),
            person: session.person,
          }
        : {};

      return (
        <Frame
          entries={registry.entries}
          overrides={overrides}
          viewKey={viewKey(resolve(registry, pathname))}
          {...account}
        >
          <Outlet />
        </Frame>
      );
    }
  }
}
