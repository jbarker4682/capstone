import { StrictMode, Suspense, lazy, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { greet } from 'sample-lib';
import { SCOPE, StyleProvider, baseCss, removeStyles, useStyles } from './styles.ts';

const Card = lazy(async () => ({ default: (await import('./catalog/Card.tsx')).Card }));

const roots = new Map<Element, Root>();

function App({ name }: { name: string }) {
  useStyles('sample-web:base', baseCss);
  const [open, setOpen] = useState(false);
  return (
    <div className="greeting">
      <p>{greet(name)}</p>
      <button type="button" onClick={() => setOpen(true)}>
        Show card
      </button>
      {open && (
        <Suspense fallback={<p>Loading…</p>}>
          <Card />
        </Suspense>
      )}
    </div>
  );
}

export function mount(container: Element, props: Record<string, unknown> = {}): void {
  unmount(container);
  const name = typeof props['name'] === 'string' ? props['name'] : 'world';
  const root = createRoot(container);
  roots.set(container, root);
  container.setAttribute(SCOPE, '');
  root.render(
    <StrictMode>
      <StyleProvider value={container}>
        <App name={name} />
      </StyleProvider>
    </StrictMode>,
  );
}

export function unmount(container: Element): void {
  const root = roots.get(container);
  if (!root) {return;}
  root.unmount();
  roots.delete(container);
  removeStyles(container);
  container.removeAttribute(SCOPE);
}
