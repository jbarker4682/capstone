import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DesignSystemPicker, DesignSystemRoot, Page, Stack, vars } from 'design-system';
import type { MicroFrontendModule, MountProps } from 'federation-core';
import { muted } from './samples/muted.ts';
import { SampleGrid } from './samples/sample-grid.tsx';

const roots = new Map<Element, Root>();

function App({ basePath, path }: Pick<MountProps, 'basePath' | 'path'>) {
  return (
    <DesignSystemRoot>
      <Page>
        <Stack gap="space.4">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: vars['space.3'] }}>
            <div>
              <h1 style={{ margin: 0 }}>Design system</h1>
              <p style={{ ...muted, fontSize: vars['font.size.md'] }}>The components every page uses, in the design system picked here.</p>
            </div>
            <DesignSystemPicker />
          </div>
          <p style={muted}>
            Every component the design system exports, with sample values. Each reads the picked system&apos;s tokens;
            contrast is checked per system and theme at build time.
          </p>
          <SampleGrid />
          {/* host-e2e reads the mount props here */}
          <p style={muted}>
            Mounted at {basePath} (path {path})
          </p>
        </Stack>
      </Page>
    </DesignSystemRoot>
  );
}

// Mounting an already mounted container re-renders it in place (e.g. a new path)
export const mount: MicroFrontendModule['mount'] = (container, props) => {
  let root = roots.get(container);
  if (!root) {
    root = createRoot(container);
    roots.set(container, root);
  }
  root.render(
    <StrictMode>
      <App basePath={props.basePath} path={props.path} />
    </StrictMode>,
  );
};

export const unmount: MicroFrontendModule['unmount'] = (container) => {
  roots.get(container)?.unmount();
  roots.delete(container);
};
