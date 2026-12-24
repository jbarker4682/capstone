import { useNavigate, useRouter, type AnyRouter } from '@tanstack/react-router';
import { DesignSystemRoot, MenuButton, NavList, vars } from 'design-system';
import type { RemoteRegistration } from 'federation-core';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { AccountMenu, Person } from '../sign-in/sign-in.ts';
import { OverridesBanner, type ActiveOverride } from './overrides-banner.tsx';

export interface FrameProps {
  entries: RemoteRegistration[];
  overrides: ActiveOverride[];
  /**
   * Identifies the view (home, a remote, not found); focus moves to the main area when it changes. A remote's view is
   * `remote:<id>` (the router's viewKey), which marks that remote's tab current.
   */
  viewKey: string;
  /** Who is signed in; absent when the host has no sign-in. */
  person?: Person;
  /** The name menu's heading and items, given by the sign-in option; the frame adds none of its own. */
  menu?: AccountMenu;
  children: ReactNode;
}

// The name menu's initials circle, whose size also sets the header's height
const AVATAR_SIZE = '2rem';

// The tabs sit on the header's bottom border; the name menu wraps below them on a narrow screen (WCAG 1.4.10). The
// row is the avatar with space.3 above and below (the bottom border adds its own width), and the name menu reaches
// the window's top and right edges, so the avatar has the same space above, below and after the caret
const header: CSSProperties = {
  flex: 'none',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-end',
  justifyContent: 'space-between',
  gap: vars['space.3'],
  minHeight: `calc(${AVATAR_SIZE} + 2 * ${vars['space.3']} + ${vars['border.width']})`,
  padding: `0 0 0 ${vars['space.4']}`,
  borderBottom: `${vars['border.width']} solid ${vars['theme.border']}`,
};

// The name menu's trigger fills the header's row, so its own inline padding is the space after the caret and the
// avatar sits in the row's middle
const nameMenuRow: CSSProperties = { alignSelf: 'stretch', display: 'flex' };

// On a full-height window the root is a column and main takes the rest of it, so a page can fill main and scroll
// its own areas; a page that only grows scrolls inside main, under a header that stays put
const mainArea: CSSProperties = { flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' };

const initials: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: AVATAR_SIZE,
  height: AVATAR_SIZE,
  borderRadius: '50%',
  background: vars['theme.accent'],
  color: vars['theme.accent-text'],
  fontSize: vars['font.size.sm'],
  fontWeight: vars['font.weight.bold'],
};

// A tab hovered or focused starts loading its app, as TanStack's own Link does for `defaultPreload: 'intent'`; a
// failed preload is only logged, and the click shows the entry's error view (react-router link.js preloadLink)
function preload(router: AnyRouter, href: string): void {
  router.preloadRoute({ to: href }).catch((error: unknown) => {
    console.warn('preload failed', href, error);
  });
}

// The menu's name is the visible text; the initials circle only repeats it
function NameMenu({ person, menu }: { person: Person; menu: AccountMenu }) {
  const label = (
    <>
      <span aria-hidden="true" style={initials}>
        {person.firstName.charAt(0)}
        {person.lastName.charAt(0)}
      </span>
      {person.firstName} {person.lastName} · {person.title}
    </>
  );
  return (
    <div style={nameMenuRow}>
      <MenuButton label={label} heading={menu.heading} items={menu.items} {...(menu.selected !== undefined && { selected: menu.selected })} />
    </div>
  );
}

export function Frame({ entries, overrides, viewKey, person, menu, children }: FrameProps) {
  const main = useRef<HTMLElement>(null);
  const shownKey = useRef(viewKey);
  const navigate = useNavigate();
  const router = useRouter();

  // Not on first load (the page itself is the change) and not within an entry (its own routing owns focus)
  useEffect(() => {
    if (shownKey.current === viewKey) {return;}
    shownKey.current = viewKey;
    main.current?.focus();
  }, [viewKey]);

  // One tab per registry entry, in the registry's order; no entry is named here (AGENTS.md 0.0)
  return (
    <DesignSystemRoot page>
      <OverridesBanner overrides={overrides} />
      <header style={header}>
        <NavList
          label="Workspace"
          orientation="horizontal"
          items={entries.map((entry) => ({
            id: entry.id,
            href: entry.path,
            label: entry.name,
            ...(viewKey === `remote:${entry.id}` && { current: true }),
          }))}
          onNavigate={(href) => void navigate({ to: href })}
          onPreload={(href) => preload(router, href)}
        />
        {person && menu && <NameMenu person={person} menu={menu} />}
      </header>
      {/* Each page sets its own width and padding and renders its own h1 (micro-frontend contract); the host's views use Page */}
      <main ref={main} tabIndex={-1} style={mainArea}>
        {children}
      </main>
    </DesignSystemRoot>
  );
}
