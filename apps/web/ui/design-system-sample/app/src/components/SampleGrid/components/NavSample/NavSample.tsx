import { useState } from 'react';
import { Card, NavList, TrashIcon, type NavListItem } from 'design-system';
import { Note } from '../Note/Note.tsx';
import { LIST, TABS } from './constants.ts';

export function NavSample() {
  const [item, setItem] = useState('current');
  const [tab, setTab] = useState('overview');
  const [note, setNote] = useState('');

  const items: NavListItem[] = LIST.map(({ id, label }) => ({
    id,
    label,
    href: `#${id}`,
    current: id === item,
    action: { label: 'Delete', icon: <TrashIcon />, onPress: () => setNote(`Delete pressed for ${label}; the sample keeps it.`) },
  }));

  const tabs: NavListItem[] = TABS.map(({ id, label }) => ({ id, label, href: `#${id}`, current: id === tab }));

  return (
    <Card level={2} title="Nav list">
      <NavList label="Sample list" items={items} onNavigate={(href) => setItem(href.slice(1))} />
      <Note text={note} />
      <NavList label="Sample tabs" orientation="horizontal" items={tabs} onNavigate={(href) => setTab(href.slice(1))} />
    </Card>
  );
}
