import { RouterProvider } from '@tanstack/react-router';
import { parseOverrides, type AppliedOverrides } from 'federation-core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startWebVitals, traceRelay } from 'web-shared-telemetry';
import { createFederation, createLoader } from './loader.ts';
import { saveOverrides, storedOverrides } from './overrides.ts';
import { loadRegistry } from './registry.ts';
import { createHostRouter } from './router.tsx';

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

const container = document.getElementById('root');
if (!container) throw new Error('host: the page has no #root element');

const router = createHostRouter({ registry: startRegistry(), loader: createLoader(createFederation()) });

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
