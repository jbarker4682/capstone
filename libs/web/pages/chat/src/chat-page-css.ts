import { BAR_HEIGHT, styleSheet, vars, type StyleRules } from 'design-system';
import {
  CHAT_PANE_MIN_REM,
  COLUMN_REM,
  GUTTER_REM,
  PAGE_ROW,
  RAIL_TIER_FROM_REM,
  SHORT_WINDOW_REM,
} from './chat-layout.ts';

/** The class of each part of the chat page's layout, which `chatPageCss` styles. */
export const CHAT_CLASS = {
  /** The one centred column the welcome, the answers and the question box share. */
  column: 'chat-column',

  composer: 'chat-composer',

  /** A part a keyboard can focus whose ring shows only on keyboard focus. */
  focusable: 'chat-focusable',

  /** The tier's space either side of the column. */
  gutter: 'chat-gutter',

  header: 'chat-header',

  headerSummary: 'chat-header-summary',

  headerTitle: 'chat-header-title',

  /** The page's own button that opens the history drawer, shown only in the tier without the panel or its rail. */
  historyButton: 'chat-history-button',

  /** The welcome's slot above the question box: the greeting, at the slot's end. */
  lead: 'chat-lead',

  /** The chat area beside the panel: its top row, then the heading or the answers, the question box and the suggestions. */
  pane: 'chat-pane',

  /** The page row: the history panel and the chat pane, the container the tiers measure. */
  row: 'chat-row',

  /** The slot under the question box, holding the welcome's suggestions; it grows on the welcome only. */
  suggestions: 'chat-suggestions',

  /** The answers' slot above the question box, which scrolls on its own. */
  thread: 'chat-thread',
};

const at = (name: string) => `[data-ds] .${name}`;
const row = at(CHAT_CLASS.row);
const pane = at(CHAT_CLASS.pane);
const column = at(CHAT_CLASS.column);
const header = at(CHAT_CLASS.header);
const historyButton = at(CHAT_CLASS.historyButton);
const lead = at(CHAT_CLASS.lead);
const thread = at(CHAT_CLASS.thread);
const composer = at(CHAT_CLASS.composer);
const suggestions = at(CHAT_CLASS.suggestions);
const focusable = at(CHAT_CLASS.focusable);

// The tier with no panel or rail beside the chat (a narrow row, or a window too short to fill): the side space shrinks
// to 1rem and the column to the pane, the page's own history button shows at the start of the top row (on the welcome
// too, in a top row of its own), and the conversation header wraps its summary onto a line of its own, so nothing
// scrolls sideways at 320px (WCAG 1.4.10)
const withoutPanel: StyleRules = {
  [pane]: {
    '--chat-gutter': `${GUTTER_REM.mobile}rem`,
    minWidth: 0,
  },
  [column]: {
    minWidth: 0,
  },
  [historyButton]: {
    display: 'flex',
  },
  [`${header}[data-welcome]`]: {
    display: 'flex',
  },
  [header]: {
    flexWrap: 'wrap',
    paddingBlock: vars['space.2'],
    rowGap: vars['space.2'],
  },
  [`${header} .${CHAT_CLASS.headerSummary}`]: {
    flex: '1 1 100%',
    whiteSpace: 'normal',
  },
};

/**
 * The chat page's layout. The page row is a container whose width picks the tier (a container query, since the host's
 * frame, not the window, sets the room the page gets) and never wraps: the history panel's own tier rules decide what
 * of it shows. The chat pane takes the rest of the row, at least the column's minimum and the side space either side
 * beside the panel or its rail. The side space is one custom property, `--chat-gutter`, set per tier on the pane and
 * read by each of its slots and by the conversation header, so nothing is padded twice and the header's border still
 * spans the pane. On a full-height window the pane is the row's height and its slots stack in one column: the
 * greeting or the answers, the question box, then the suggestions. On the welcome the first and last slots share the
 * free height, so the greeting, the box and the suggestions sit centred as one group; in a conversation the
 * suggestions' slot takes none, so the box is docked under the answers. The box stays one element across the two
 * views, and the suggestions' slot eases its share of the height, so the box glides between the two places, at once
 * when the reader asks for reduced motion. The answers' region and an overflowing answer block show their focus ring
 * on keyboard focus only (`:focus-visible`), drawn inside their edge so their scrolling parent never cuts it off.
 */
export const chatPageCss = styleSheet({
  [row]: {
    alignItems: 'stretch',
    container: `${PAGE_ROW} / inline-size`,
    display: 'flex',
    flex: 1,
    flexWrap: 'nowrap',
    minHeight: 0,
  },
  [pane]: {
    '--chat-gutter': `${GUTTER_REM.desktop}rem`,
    display: 'flex',
    flex: '1 1 0',
    flexDirection: 'column',
    maxHeight: '100%',
    minHeight: 0,
    minWidth: `${CHAT_PANE_MIN_REM}rem`,
  },
  [at(CHAT_CLASS.gutter)]: {
    paddingInline: 'var(--chat-gutter)',
  },
  [column]: {
    marginInline: 'auto',
    maxWidth: `${COLUMN_REM.max}rem`,
    minWidth: `${COLUMN_REM.min}rem`,
    width: '100%',
  },
  [header]: {
    alignItems: 'center',
    borderBottom: `${vars['border.width']} solid ${vars['theme.border']}`,
    display: 'flex',
    flex: 'none',
    gap: vars['space.4'],
    justifyContent: 'space-between',
    minHeight: BAR_HEIGHT,
    paddingInline: 'var(--chat-gutter)',
  },
  [`${header}[data-welcome]`]: {
    borderBottom: 0,
    display: 'none',
  },
  [`${header} .${CHAT_CLASS.headerTitle}`]: {
    flex: 1,
    fontSize: vars['font.size.lg'],
    margin: 0,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  [`${header} .${CHAT_CLASS.headerSummary}`]: {
    color: vars['theme.text-muted'],
    flex: 'none',
    fontSize: vars['font.size.sm'],
    margin: 0,
    whiteSpace: 'nowrap',
  },
  [historyButton]: {
    display: 'none',
  },
  [lead]: {
    display: 'flex',
    flex: '1 1 auto',
    flexDirection: 'column',
    minHeight: 0,
    overflowY: 'auto',
    paddingBlock: `${vars['space.4']} ${vars['space.2']}`,
  },
  [`${lead} > .${CHAT_CLASS.column}`]: {
    marginBlockStart: 'auto',
  },
  [thread]: {
    flex: '1 1 auto',
    minHeight: 0,
    overflowY: 'auto',
    paddingBlock: vars['space.4'],
  },
  [composer]: {
    flex: 'none',
    paddingBlock: `${vars['space.2']} ${vars['space.4']}`,
  },
  [suggestions]: {
    flex: '0 1 auto',
    minHeight: 0,
    overflowY: 'auto',
    transition: `flex-grow ${vars['duration.fast']} ease-out`,
  },
  [`${suggestions}[data-open]`]: {
    flexGrow: 1,
  },
  [`${focusable}:focus`]: {
    outline: 'none',
  },
  [`${focusable}:focus-visible`]: {
    outline: `${vars['focus.width']} solid ${vars['theme.focus']}`,
    outlineOffset: `calc(-1 * ${vars['focus.width']})`,
  },
  '@media (prefers-reduced-motion: reduce)': {
    [suggestions]: {
      transition: 'none',
    },
  },
  '@media (forced-colors: active)': {
    [`${focusable}:focus-visible`]: {
      outlineColor: 'Highlight',
    },
  },
  [`@container ${PAGE_ROW} (width < ${RAIL_TIER_FROM_REM}rem)`]: withoutPanel,
  [`@media (height < ${SHORT_WINDOW_REM}rem)`]: withoutPanel,
});
