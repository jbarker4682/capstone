import { StrictMode, Suspense, lazy, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
// The library is imported by path: a package cannot depend on itself by name
import { Button, DesignSystemRoot, TextField, type Theme } from '../../../src/index.ts';

const Form = lazy(async () => ({ default: (await import('./lazy/Form.tsx')).Form }));

const roots = new Map<Element, Root>();

function App({ theme }: { theme: Theme | undefined }) {
  const [showForm, setShowForm] = useState(false);
  return (
    <DesignSystemRoot theme={theme}>
      <TextField label="Name" />
      <Button onPress={() => setShowForm(true)}>Show form</Button>
      {showForm && (
        <Suspense fallback={null}>
          <Form />
        </Suspense>
      )}
    </DesignSystemRoot>
  );
}

function themeOf(props: Record<string, unknown>): Theme | undefined {
  return props['theme'] === 'light' || props['theme'] === 'dark' ? props['theme'] : undefined;
}

// Mounting an already mounted container re-renders it in place (e.g. a live theme switch)
export function mount(container: Element, props: Record<string, unknown> = {}): void {
  let root = roots.get(container);
  if (!root) {
    root = createRoot(container);
    roots.set(container, root);
  }
  root.render(
    <StrictMode>
      <App theme={themeOf(props)} />
    </StrictMode>,
  );
}

export function unmount(container: Element): void {
  roots.get(container)?.unmount();
  roots.delete(container);
}
