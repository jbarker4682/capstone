import { notFound } from '@tanstack/react-router';
import { resolve } from 'federation-core';

import { showsWorkspace } from '../../functions/shows-workspace.ts';
import type { HostContext } from '../../types.ts';

/**
 * Resolves the active micro-frontend entry for `/capstone/$`, blocks remote code loading when the
 * visitor is not signed in, and loads the matched module through the host federation loader.
 */
export async function loadEntry({
  context,
  location,
}: {
  context: HostContext;
  location: { pathname: string };
}) {
  const [{ registry }, signIn, session] = await Promise.all([
    context.registry,
    context.signIn,
    context.session,
  ]);

  const resolution = resolve(registry, location.pathname);

  if (resolution.kind !== 'entry') {
    throw notFound();
  }

  // No remote code for a visitor the Sign-in prompt is shown to; the root view renders no outlet then
  if (!showsWorkspace(session)) {
    return {
      ...resolution,
      module: undefined,
      onUnauthorized: undefined,
    };
  }

  const onUnauthorized = session.state === 'signed-in'
    ? () => {
        void signIn.signOut();
      }
    : undefined;

  const module = await context.loader.load(resolution.entry);

  return {
    ...resolution,
    module,
    onUnauthorized,
  };
}
