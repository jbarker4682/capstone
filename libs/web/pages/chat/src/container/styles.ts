import { vars } from 'design-system';
import type { CSSProperties } from 'react';

export const COLUMN_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
};

// The chat column's own blocks, `space.4` apart
export const STACK_STYLE: CSSProperties = {
  ...COLUMN_STYLE,
  gap: vars['space.4'],
};

export const CONVERSATION_LIST_STYLE: CSSProperties = {
  ...STACK_STYLE,
  listStyle: 'none',
  margin: 0,
  padding: 0,
};

// A question: a raised block at the column's end, at most 70% of its width, with its line breaks kept and long words
// wrapped; its smaller bottom-end corner marks the asker's side
export const QUESTION_BLOCK_STYLE: CSSProperties = {
  alignSelf: 'flex-end',
  background: vars['theme.surface-raised'],
  borderEndEndRadius: vars['radius.sm'],
  borderEndStartRadius: `calc(2 * ${vars['radius.md']})`,
  borderStartEndRadius: `calc(2 * ${vars['radius.md']})`,
  borderStartStartRadius: `calc(2 * ${vars['radius.md']})`,
  fontWeight: vars['font.weight.medium'],
  margin: 0,
  maxWidth: '70%',
  minWidth: 0,
  overflow: 'auto',
  overflowWrap: 'anywhere',
  padding: vars['space.3'],
  textAlign: 'start',
  whiteSpace: 'pre-wrap',
};

// An answer's A2UI components: a raised block the column's full width; anything wider scrolls inside it
export const ANSWER_BLOCK_STYLE: CSSProperties = {
  alignSelf: 'stretch',
  background: vars['theme.surface-raised'],
  borderRadius: vars['radius.md'],
  minWidth: 0,
  overflow: 'auto',
  padding: vars['space.4'],
};

// A turn's time: muted and small, at the column's end under the turn, outside its A2UI block, so it never reads as an
// answer's own "Data as of" time
export const TURN_TIME_STYLE: CSSProperties = {
  alignSelf: 'flex-end',
  color: vars['theme.text-muted'],
  fontSize: vars['font.size.sm'],
  margin: 0,
};

export const STALE_NOTICE_STYLE: CSSProperties = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: vars['space.2'],
};

export const STALE_TEXT_STYLE: CSSProperties = {
  margin: 0,
};
