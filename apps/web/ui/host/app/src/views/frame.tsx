import { Link } from '@tanstack/react-router';
import { DesignSystemRoot } from 'design-system';
import { SITE_ROOT, type RegistryEntry } from 'federation-core';
import { useEffect, useRef, type ReactNode } from 'react';
import { OverridesBanner, type ActiveOverride } from './overrides-banner.tsx';
import { targetLink } from './target-link.ts';
import { SITE_NAME } from './title.ts';

export interface FrameProps {
  entries: RegistryEntry[];
  overrides: ActiveOverride[];
  /** Identifies the view (home, an entry, not found); focus moves to the main area when it changes. */
  viewKey: string;
  children: ReactNode;
}

export function Frame({ entries, overrides, viewKey, children }: FrameProps) {
  const main = useRef<HTMLElement>(null);
  const shownKey = useRef(viewKey);

  // Not on first load (the page itself is the change) and not within an entry (its own routing owns focus)
  useEffect(() => {
    if (shownKey.current === viewKey) return;
    shownKey.current = viewKey;
    main.current?.focus();
  }, [viewKey]);

  return (
    <DesignSystemRoot>
      <OverridesBanner overrides={overrides} />
      <header>
        <Link to={SITE_ROOT} style={targetLink}>
          {SITE_NAME}
        </Link>
        <nav aria-label="Micro-frontends">
          <ul>
            {entries.map((entry) => (
              <li key={entry.id}>
                <Link to={entry.path} style={targetLink}>
                  {entry.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main ref={main} tabIndex={-1}>
        {children}
      </main>
    </DesignSystemRoot>
  );
}
