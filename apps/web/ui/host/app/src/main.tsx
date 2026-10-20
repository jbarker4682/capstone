import { RouterProvider } from '@tanstack/react-router';
import { OVERRIDE_STORAGE_KEY, parseOverrides, type AppliedOverrides } from 'federation-core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createFederation, createLoader } from './loader.ts';
import { loadRegistry } from './registry.ts';
import { createHostRouter } from './router.tsx';

function storedOverrides(): string | null {
  // Reading storage throws when the browser blocks site data; that just means no stored overrides
  try {
    return localStorage.getItem(OVERRIDE_STORAGE_KEY);
  } catch {
    return null;
  }
}

async function startRegistry(): Promise<AppliedOverrides> {
  const url = document.querySelector('meta[name="mfe-registry"]')?.getAttribute('content');
  if (!url) throw new Error('registry: the page has no <meta name="mfe-registry"> URL');
  return loadRegistry(url, parseOverrides(window.location.search, storedOverrides()).overrides);
}

const container = document.getElementById('root');
if (!container) throw new Error('host: the page has no #root element');

const router = createHostRouter({ registry: startRegistry(), loader: createLoader(createFederation()) });

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
