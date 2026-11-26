import { StrictMode, Suspense, lazy, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Button, DesignSystemRoot, Stack, TextField } from 'design-system';
import type { MicroFrontendModule, MountProps } from 'federation-core';

const Form = lazy(async () => ({ default: (await import('./lazy/Form.tsx')).Form }));

const roots = new Map<Element, Root>();

function App({ basePath, path }: Pick<MountProps, 'basePath' | 'path'>) {
  const [showForm, setShowForm] = useState(false);
  return (
    <DesignSystemRoot>
      <Stack gap="space.3">
        <p style={{ margin: 0 }}>Base path: {basePath}</p>
        <p style={{ margin: 0 }}>Path: {path}</p>
        <TextField label="Name" />
        <div>
          <Button onPress={() => setShowForm(true)}>Show form</Button>
        </div>
        {showForm && (
          <Suspense fallback={null}>
            <Form />
          </Suspense>
        )}
      </Stack>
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
