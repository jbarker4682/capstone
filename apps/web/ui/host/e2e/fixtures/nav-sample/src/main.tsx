import { StrictMode, useEffect, useState, type MouseEvent } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { MicroFrontendModule, MountProps } from 'federation-core';

declare global {
  interface Window {
    /** How many times the host has called `mount`; the navigation tests count remounts with it. */
    __mounts?: number;
  }
}

const roots = new Map<Element, Root>();

// Router-free on purpose: the tests check how the host reacts to a micro-frontend's own history changes
function App({ basePath, path, navigate, config }: Pick<MountProps, 'basePath' | 'path' | 'navigate' | 'config'>) {
  const [current, setCurrent] = useState(path);

  useEffect(() => {
    const onPopState = () => setCurrent(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const inner = `${basePath}/inner`;
  const openInner = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    window.history.pushState(null, '', inner);
    setCurrent(inner);
  };

  // One root element, as a real page has: the host's slot lays its children out as a flex column
  return (
    <div>
      <h1>Nav sample</h1>
      <p>Path: {current}</p>
      <p>Config: {JSON.stringify(config)}</p>
      <a href={inner} onClick={openInner}>
        Inner page
      </a>
      <button type="button" onClick={() => navigate('/capstone/design-system')}>
        Go to design system
      </button>
    </div>
  );
}

export const mount: MicroFrontendModule['mount'] = (container, props) => {
  window.__mounts = (window.__mounts ?? 0) + 1;
  let root = roots.get(container);
  if (!root) {
    root = createRoot(container);
    roots.set(container, root);
  }
  root.render(
    <StrictMode>
      <App basePath={props.basePath} path={props.path} navigate={props.navigate} config={props.config} />
    </StrictMode>,
  );
};

export const unmount: MicroFrontendModule['unmount'] = (container) => {
  roots.get(container)?.unmount();
  roots.delete(container);
};
