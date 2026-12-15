import { MUTED_STYLE } from '../../../../styles.ts';
import type { NoteProps } from './types.ts';

/** What the last press in a sample did, announced politely. */
export function Note({ text }: NoteProps) {
  return (
    <p aria-live="polite" style={MUTED_STYLE}>
      {text}
    </p>
  );
}
