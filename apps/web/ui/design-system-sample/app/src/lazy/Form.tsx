import { useState } from 'react';
import { Button, Form as DesignSystemForm, NumberField, Select, Stack, TextField, vars } from 'design-system';
import { muted } from '../samples/muted.ts';

const categories = [
  { id: 'one', label: 'Option one' },
  { id: 'two', label: 'Option two' },
  { id: 'three', label: 'Option three' },
];

export function Form() {
  const [note, setNote] = useState('');
  return (
    <DesignSystemForm
      aria-label="Sample form"
      onSubmit={(event) => {
        event.preventDefault();
        setNote('Submitted.');
      }}
      onReset={() => setNote('')}
    >
      <Stack gap="space.3">
        <TextField label="Description" defaultValue="Sample item" />
        <NumberField label="Amount" currency="USD" defaultValue={48.2} />
        <Select label="Category" items={categories} defaultSelectedKey="one" />
        <NumberField label="Quantity" defaultValue={-3} isInvalid errorMessage="Enter a number of 1 or more." />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: vars['space.2'] }}>
          <Button type="submit">Submit</Button>
          <Button type="reset" variant="secondary">
            Cancel
          </Button>
        </div>
        <p aria-live="polite" style={muted}>
          {note}
        </p>
      </Stack>
    </DesignSystemForm>
  );
}
