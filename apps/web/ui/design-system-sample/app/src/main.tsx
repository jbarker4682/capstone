import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { MicroFrontendModule } from 'federation-core';
import { ROOTS_MAP } from './constants.ts';
import { App } from './container/App/App.tsx';

// Mounting an already mounted container re-renders it in place (e.g. a new path)
export const mount: MicroFrontendModule['mount'] = (container, props) => {
  let root = ROOTS_MAP.get(container);

  if (!root) {
    root = createRoot(container);
    ROOTS_MAP.set(container, root);
  }

  root.render(
    <StrictMode>
      <App basePath={props.basePath} path={props.path} />
    </StrictMode>,
  );
};

export const unmount: MicroFrontendModule['unmount'] = (container) => {
  ROOTS_MAP.get(container)?.unmount();
  ROOTS_MAP.delete(container);
};
