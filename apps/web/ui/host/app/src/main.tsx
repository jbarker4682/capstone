import { RouterProvider } from '@tanstack/react-router';
import { applyStoredDesignSystem } from 'design-system';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startWebVitals, traceRelay } from 'web-shared-telemetry';

import { createFederation } from './functions/create-federation.ts';
import { createLoader } from './functions/create-loader.ts';
import { createPageDeps } from './functions/create-page-deps.ts';
import { startRegistry } from './functions/start-registry.ts';
import { createHostRouter } from './routes/create-host-router.ts';
import { DEFAULT_SIGN_IN, SIGN_IN_OPTIONS } from './sign-in/options.ts';
import { selectSignIn } from './sign-in/select-sign-in.ts';

// Once per page load, before any app mounts: the chat service relays the
// browser's spans and the host has no API of its own (spec 012 Phase 7 Q1)
startWebVitals(traceRelay('/api/chat/traces'));

// Before first render, so workspace never shows in the default design system first
applyStoredDesignSystem(window.localStorage);

const container = document.getElementById('root');

if (!container) {
  throw new Error('host: the page has no #root element');
}

// Once per page load, like the registry: navigating never asks the chat service again (Phase 4 plan D6)
const registry = startRegistry();

const signIn = registry.then(({ registry: { auth } }) => {
  return selectSignIn(
    SIGN_IN_OPTIONS,
    DEFAULT_SIGN_IN,
    auth,
    createPageDeps(),
  );
});

const session = signIn.then((option) => {
  return option.session();
});

const router = createHostRouter({
  loader: createLoader(createFederation()),
  registry,
  session,
  signIn,
});

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
