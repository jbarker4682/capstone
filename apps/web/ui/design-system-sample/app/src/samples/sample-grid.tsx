import { Suspense, lazy, useState, type CSSProperties } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  CollapsiblePanel,
  ConfirmDialog,
  MenuButton,
  NavList,
  ProgressIndicator,
  RadioGroup,
  Switch,
  TextArea,
  TrashIcon,
  vars,
  type NavListItem,
} from 'design-system';
import { muted } from './muted.ts';
import { SampleTable } from './sample-table.tsx';

// Its own chunk, loaded on first render: host-e2e checks that a lazily loaded chunk takes the host's shared copies
const Form = lazy(async () => ({ default: (await import('../lazy/Form.tsx')).Form }));

const grid: CSSProperties = {
  display: 'grid',
  // Two columns while each gets 22rem, else one; never three, since a column is at least half the row
  gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, max(22rem, calc((100% - ${vars['space.4']}) / 2))), 1fr))`,
  gap: vars['space.4'],
};
const inline: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: vars['space.2'] };
const fullWidth: CSSProperties = { gridColumn: '1 / -1' };
// The form's height before its chunk arrives, so the samples under it do not move when it renders (layout shift)
const formSpace: CSSProperties = { minHeight: '30rem' };
const column: CSSProperties = { display: 'flex', flexDirection: 'column', gap: vars['space.3'] };
// The box a bare text area sits in, as the chat's question box draws it
const raisedBox: CSSProperties = {
  padding: vars['space.3'],
  border: `${vars['border.width']} solid ${vars['theme.border']}`,
  borderRadius: `calc(2 * ${vars['radius.md']})`,
  background: vars['theme.surface-raised'],
};

const LIST = [
  { id: 'current', label: 'Current item' },
  { id: 'second', label: 'Second item' },
];
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'details', label: 'Details' },
  { id: 'history', label: 'History' },
];
const GROUP_BY = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

const asOf = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(2026, 10, 26, 16, 8));

/** What the last press in a sample did, announced politely. */
function Note({ text }: { text: string }) {
  return (
    <p aria-live="polite" style={muted}>
      {text}
    </p>
  );
}

function NavSample() {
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

function TextAreaSample() {
  const [note, setNote] = useState('');
  return (
    <Card level={2} title="Text area">
      <form
        aria-label="Sample message"
        style={column}
        onSubmit={(event) => {
          event.preventDefault();
          setNote('Enter sent the message; Shift+Enter adds a line.');
        }}
      >
        <TextArea label="Notes" description="Grows with its text up to four lines, then scrolls." maxRows={4} />
        <div style={raisedBox}>
          <TextArea label="Message" bare submitOnEnter />
        </div>
      </form>
      <Note text={note} />
    </Card>
  );
}

export function SampleGrid() {
  const [alertNote, setAlertNote] = useState('');
  const [menuNote, setMenuNote] = useState('');
  const [dialogNote, setDialogNote] = useState('');
  return (
    <div style={grid}>
      <Card level={2} title="Button">
        <div style={inline}>
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button isDisabled>Disabled</Button>
        </div>
      </Card>
      <Card level={2} title="Progress indicator">
        <ProgressIndicator label="Working on your answer" />
      </Card>
      <Card level={2} title="Alert">
        <Alert tone="info">Answers use your own records only.</Alert>
        <Alert tone="warning">This answer used data from 10 minutes ago.</Alert>
        <Alert tone="error" action={{ label: 'Try again', onPress: () => setAlertNote('Try again pressed.') }}>
          The answer could not be loaded.
        </Alert>
        <Note text={alertNote} />
      </Card>
      <Card level={2} title="Form: text field, number field, select">
        <div style={formSpace}>
          <Suspense fallback={null}>
            <Form />
          </Suspense>
        </div>
      </Card>
      <TextAreaSample />
      <Card level={2} title="Checkbox, radio group, switch">
        <Checkbox defaultSelected>Include archived items</Checkbox>
        <RadioGroup label="Group by" options={GROUP_BY} defaultValue="day" />
        <Switch>Email me a weekly summary</Switch>
      </Card>
      <Card level={2} title="Card">
        <Card kicker="Kicker" title="Card title" meta={`Data as of ${asOf}`}>
          {new Intl.NumberFormat().format(1234)}
        </Card>
      </Card>
      <NavSample />
      <Card level={2} title="Menu button">
        <MenuButton
          label="Item actions"
          heading="Second item"
          items={[
            { id: 'rename', label: 'Rename', onAction: () => setMenuNote('Chose Rename.') },
            { id: 'duplicate', label: 'Duplicate', onAction: () => setMenuNote('Chose Duplicate.') },
          ]}
        />
        <Note text={menuNote} />
      </Card>
      <Card level={2} title="Collapsible panel">
        <CollapsiblePanel label="Saved views" heading="Saved views" showLabel="Show saved views" hideLabel="Hide saved views">
          <ul style={{ margin: 0 }}>
            <li>This week</li>
            <li>Overdue</li>
            <li>Owned by me</li>
          </ul>
        </CollapsiblePanel>
      </Card>
      <Card level={2} title="Confirm dialog">
        <ConfirmDialog
          title="Dialog title"
          message="The message says what will happen. Focus returns to the button that opened it."
          confirmLabel="Confirm"
          onConfirm={() => setDialogNote('Confirmed.')}
        >
          <Button variant="secondary">Open the dialog</Button>
        </ConfirmDialog>
        <Note text={dialogNote} />
      </Card>
      <div style={fullWidth}>
        <Card level={2} title="Table">
          <p style={muted}>Sorting, filtering, paging, a selected row, and sideways scrolling when columns don't fit.</p>
          <SampleTable />
        </Card>
      </div>
    </div>
  );
}
