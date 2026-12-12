import * as TanStackRouter from '@tanstack/react-router';
// The router exports no version constant; its package.json is the installed version
import routerPackage from '@tanstack/react-router/package.json' with { type: 'json' };
import type { BaseConfig } from 'federation-core';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';
import * as Telemetry from 'web-shared-telemetry';
// The version chat-app's peer range is checked against (tools-build federationOptions: ^ the installed version)
import telemetryPackage from 'web-shared-telemetry/package.json' with { type: 'json' };

/**
 * Frozen empty config passed to `Slot` when an entry defines none, keeping object identity stable
 * so `Slot` does not remount on re-render.
 */
export const EMPTY_CONFIG: BaseConfig = Object.freeze({});

/**
 * Maximum milliseconds to wait for a remote micro-frontend manifest and entry module to load.
 */
export const LOAD_TIMEOUT_MS = 10_000;

function share(version: string, lib: unknown) {
  return {
    lib: () => lib,
    shareConfig: {
      requiredVersion: `^${version}`,
      singleton: true,
    },
    version,
  };
}

/**
 * Libraries the host provides as singletons to micro-frontends declaring them as peers: one copy
 * of each per page.
 */
export const HOST_SHARED = {
  '@tanstack/react-router': share(routerPackage.version, TanStackRouter),
  react: share(React.version, React),
  'react-dom': share(ReactDOM.version, ReactDOM),
  'react-dom/client': share(ReactDOM.version, ReactDOMClient),
  'react/jsx-runtime': share(React.version, JsxRuntime),
  // One session id and one trace relay for the host's Web Vitals and the chat page's spans (spec 012 T031)
  'web-shared-telemetry': share(telemetryPackage.version, Telemetry),
};
