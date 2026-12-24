// Test host: loads the federated sample app through the Module Federation runtime, sharing React
import { createInstance } from '@module-federation/runtime';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';

interface Remote {
  mount(container: Element, props?: Record<string, unknown>): void;
  unmount(container: Element): void;
}

const share = (version: string, lib: unknown) => ({
  version,
  lib: () => lib,
  shareConfig: { singleton: true, requiredVersion: `^${version}` },
});

const federation = createInstance({
  name: 'design_system_host',
  remotes: [],
  shared: {
    react: share(React.version, React),
    'react/jsx-runtime': share(React.version, JsxRuntime),
    'react-dom': share(ReactDOM.version, ReactDOM),
    'react-dom/client': share(ReactDOM.version, ReactDOMClient),
  },
});

// One remote name per base path: the same bundle under two bases gives two independent instances
const modules = new Map<string, Promise<Remote>>();
function load(base: string): Promise<Remote> {
  let module = modules.get(base);
  if (!module) {
    const name = `sample_${base.replace(/[^a-z0-9]/gi, '_')}`;
    federation.registerRemotes([{ name, entry: `${location.origin}${base}mf-manifest.json` }]);
    module = federation.loadRemote<Remote>(`${name}/mount`).then((loaded) => {
      if (!loaded) {throw new Error(`${base} did not load`);}
      return loaded;
    });
    modules.set(base, module);
  }
  return module;
}

function element(selector: string): Element {
  const found = document.querySelector(selector);
  if (!found) {throw new Error(`no element ${selector}`);}
  return found;
}

Object.assign(window, {
  capstone: {
    async mount(base: string, selector: string, props?: Record<string, unknown>) {
      (await load(base)).mount(element(selector), props);
    },
    async unmount(base: string, selector: string) {
      (await load(base)).unmount(element(selector));
    },
  },
});
