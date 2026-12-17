import { Suspense, lazy, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  CollapsiblePanel,
  ConfirmDialog,
  MenuButton,
  ProgressIndicator,
  RadioGroup,
  Switch,
} from 'design-system';
import { MUTED_STYLE } from '../../styles.ts';
import { SampleTable } from '../SampleTable/SampleTable.tsx';
import { NavSample } from './components/NavSample/NavSample.tsx';
import { Note } from './components/Note/Note.tsx';
import { TextAreaSample } from './components/TextAreaSample/TextAreaSample.tsx';
import { AS_OF, GROUP_BY } from './constants.ts';
import { FORM_SPACE_STYLE, FULL_WIDTH_STYLE, GRID_STYLE, INLINE_STYLE, LIST_RESET_STYLE } from './styles.ts';

// Its own chunk, loaded on first render: host-e2e checks that a lazily loaded chunk takes the host's shared copies
const Form = lazy(async () => ({ default: (await import('../../lazy/Form/Form.tsx')).Form }));

export function SampleGrid() {
  const [alertNote, setAlertNote] = useState('');
  const [menuNote, setMenuNote] = useState('');
  const [dialogNote, setDialogNote] = useState('');

  return (
    <div style={GRID_STYLE}>
      <Card level={2} title="Button">
        <div style={INLINE_STYLE}>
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
        <div style={FORM_SPACE_STYLE}>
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
        <Card kicker="Kicker" title="Card title" meta={`Data as of ${AS_OF}`}>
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
          <ul style={LIST_RESET_STYLE}>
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
      <div style={FULL_WIDTH_STYLE}>
        <Card level={2} title="DataTable">
          <p style={MUTED_STYLE}>Sorting, filtering, paging, a selected row, and sideways scrolling when columns don&apos;t fit.</p>
          <SampleTable />
        </Card>
      </div>
    </div>
  );
}
