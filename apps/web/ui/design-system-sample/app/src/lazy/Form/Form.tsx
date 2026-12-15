import { useState } from 'react';
import { Button, Form as DesignSystemForm, NumberField, Select, Stack, TextField } from 'design-system';
import { MUTED_STYLE } from '../../styles.ts';
import { CATEGORIES } from './constants.ts';
import { ACTIONS_STYLE } from './styles.ts';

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
        <Select label="Category" items={CATEGORIES} defaultValue="one" />
        <NumberField label="Quantity" defaultValue={-3} isInvalid errorMessage="Enter a number of 1 or more." />
        <div style={ACTIONS_STYLE}>
          <Button type="submit">Submit</Button>
          <Button type="reset" variant="secondary">
            Cancel
          </Button>
        </div>
        <p aria-live="polite" style={MUTED_STYLE}>
          {note}
        </p>
      </Stack>
    </DesignSystemForm>
  );
}
