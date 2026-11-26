import { RouterProvider } from '@tanstack/react-router';
import { parseOverrides, type AppliedOverrides } from 'federation-core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startWebVitals, traceRelay } from 'web-shared-telemetry';
import { applyStoredDesignSystem } from './design-system-choice.ts';
import { createFederation, createLoader } from './loader.ts';
import { saveOverrides, storedOverrides } from './overrides.ts';
import { loadRegistry } from './registry.ts';
import { createHostRouter } from './router.tsx';
import { DEFAULT_SIGN_IN, SIGN_IN_OPTIONS } from './sign-in/options.ts';
import { selectSignIn } from './sign-in/select-sign-in.ts';
import type { SignInDeps } from './sign-in/sign-in.ts';

async function startRegistry(): Promise<AppliedOverrides> {
  const url = document.querySelector('meta[name="mfe-registry"]')?.getAttribute('content');
  if (!url) throw new Error('registry: the page has no <meta name="mfe-registry"> URL');
  const { overrides } = parseOverrides(window.location.search, storedOverrides());
  saveOverrides(overrides);
  return loadRegistry(url, overrides);
}

// Once per page load, before any app mounts: the chat service relays the browser's spans, and the host has no API of
// its own (spec 012 Phase 7 Q1)
startWebVitals(traceRelay('/api/chat/traces'));

// Before the first render, so the workspace never shows in the default design system first
applyStoredDesignSystem(window.localStorage);

const container = document.getElementById('root');
if (!container) throw new Error('host: the page has no #root element');

const pageDeps: SignInDeps = {
  fetch: window.fetch.bind(window),
  location: window.location,
  history: window.history,
  storage: window.sessionStorage,
  crypto: window.crypto,
};

// Once per page load, like the registry: navigating never asks the chat service again (Phase 4 plan D6)
const registry = startRegistry();
const signIn = registry.then(({ registry: { auth } }) => selectSignIn(SIGN_IN_OPTIONS, DEFAULT_SIGN_IN, auth, pageDeps));
const session = signIn.then((option) => option.session());

const router = createHostRouter({ registry, signIn, session, loader: createLoader(createFederation()) });

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
