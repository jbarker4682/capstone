import { Link, useNavigate } from '@tanstack/react-router';
import { Button, DesignSystemRoot, NavList, Page, vars } from 'design-system';
import { SITE_ROOT, type RegistryEntry } from 'federation-core';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Person } from '../sign-in/sign-in.ts';
import { DesignSystemPicker } from './design-system-picker.tsx';
import { OverridesBanner, type ActiveOverride } from './overrides-banner.tsx';
import { targetLink } from './target-link.ts';
import { SITE_NAME } from './title.ts';

export interface FrameProps {
  entries: RegistryEntry[];
  overrides: ActiveOverride[];
  /**
   * Identifies the view (home, an entry, not found); focus moves to the main area when it changes. An entry's view is
   * `entry:<id>` (the router's viewKey), which marks that entry current in the navigation.
   */
  viewKey: string;
  /** Who is signed in; absent when the host has no sign-in. */
  person?: Person;
  onSignOut?: () => void;
  children: ReactNode;
}

const header: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-end',
  justifyContent: 'space-between',
  gap: vars['space.3'],
  padding: `${vars['space.3']} ${vars['space.4']}`,
  borderBottom: `${vars['border.width']} solid ${vars['theme.border']}`,
};

const account: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: vars['space.3'] };

// The navigation beside the main area; it moves above it when the two don't fit side by side (WCAG 1.4.10)
const body: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: vars['space.4'], paddingBlock: vars['space.4'] };

export function Frame({ entries, overrides, viewKey, person, onSignOut, children }: FrameProps) {
  const main = useRef<HTMLElement>(null);
  const shownKey = useRef(viewKey);
  const navigate = useNavigate();

  // Not on first load (the page itself is the change) and not within an entry (its own routing owns focus)
  useEffect(() => {
    if (shownKey.current === viewKey) return;
    shownKey.current = viewKey;
    main.current?.focus();
  }, [viewKey]);

  return (
    <DesignSystemRoot page>
      <OverridesBanner overrides={overrides} />
      <header style={header}>
        <Link to={SITE_ROOT} style={{ ...targetLink, fontWeight: vars['font.weight.medium'] }}>
          {SITE_NAME}
        </Link>
        <div style={account}>
          <DesignSystemPicker />
          {person && (
            <p style={{ margin: 0 }}>
              {person.firstName} {person.lastName} ({person.login}) · {person.title}
            </p>
          )}
          {onSignOut && <Button onPress={onSignOut}>Sign out</Button>}
        </div>
      </header>
      <div style={body}>
        <div style={{ flex: '0 1 14rem', minWidth: 0, paddingInlineStart: vars['space.4'] }}>
          <NavList
            label="Micro-frontends"
            items={entries.map((entry) => ({
              id: entry.id,
              href: entry.path,
              label: entry.name,
              ...(viewKey === `entry:${entry.id}` && { current: true }),
            }))}
            onNavigate={(href) => void navigate({ to: href })}
          />
        </div>
        <main ref={main} tabIndex={-1} style={{ flex: '1 1 30rem', minWidth: 0 }}>
          <Page>{children}</Page>
        </main>
      </div>
    </DesignSystemRoot>
  );
}
