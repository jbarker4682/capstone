import { useState } from 'react';
import { Card, TextArea } from 'design-system';
import { COLUMN_STYLE, RAISED_BOX_STYLE } from '../../styles.ts';
import { Note } from '../Note/Note.tsx';

export function TextAreaSample() {
  const [note, setNote] = useState('');

  return (
    <Card level={2} title="Text area">
      <form
        aria-label="Sample message"
        style={COLUMN_STYLE}
        onSubmit={(event) => {
          event.preventDefault();
          setNote('Enter sent the message; Shift+Enter adds a line.');
        }}
      >
        <TextArea label="Notes" description="Grows with its text up to four lines, then scrolls." maxRows={4} />
        <div style={RAISED_BOX_STYLE}>
          <TextArea label="Message" bare submitOnEnter />
        </div>
      </form>
      <Note text={note} />
    </Card>
  );
}
