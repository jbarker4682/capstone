import { BAR_HEIGHT, vars } from 'design-system';
import { CHAT_PANE_MIN_REM, COLUMN_REM, GUTTER_REM, PAGE_ROW, RAIL_TIER_FROM_REM, SHORT_WINDOW_REM } from './chat-layout.ts';

/** The class of each part of the chat page's layout, which `chatPageCss` styles. */
export const CHAT_CLASS = {
  /** The page row: the history panel and the chat pane, the container the tiers measure. */
  row: 'chat-row',
  /** The chat area beside the panel: its top row, then the heading or the answers, the question box and the suggestions. */
  pane: 'chat-pane',
  /** The one centred column the welcome, the answers and the question box share. */
  column: 'chat-column',
  /** The tier's space either side of the column. */
  gutter: 'chat-gutter',
  header: 'chat-header',
  headerTitle: 'chat-header-title',
  headerSummary: 'chat-header-summary',
  /** The page's own button that opens the history drawer, shown only in the tier without the panel or its rail. */
  historyButton: 'chat-history-button',
  /** The welcome's slot above the question box: the greeting, at the slot's end. */
  lead: 'chat-lead',
  /** The answers' slot above the question box, which scrolls on its own. */
  thread: 'chat-thread',
  composer: 'chat-composer',
  /** The slot under the question box, holding the welcome's suggestions; it grows on the welcome only. */
  suggestions: 'chat-suggestions',
  /** A part a keyboard can focus whose ring shows only on keyboard focus. */
  focusable: 'chat-focusable',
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
const withoutPanel = `${pane} { --chat-gutter: ${GUTTER_REM.mobile}rem; min-width: 0; }
${column} { min-width: 0; }
${historyButton} { display: flex; }
${header}[data-welcome] { display: flex; }
${header} { flex-wrap: wrap; row-gap: ${vars['space.2']}; padding-block: ${vars['space.2']}; }
${header} .${CHAT_CLASS.headerSummary} { flex: 1 1 100%; white-space: normal; }`;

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
 * on keyboard focus only (`:focus-visible`), drawn inside their edge so their scrolling parent never cuts it off
 */
export const chatPageCss = `${row} { flex: 1; min-height: 0; display: flex; flex-wrap: nowrap; align-items: stretch; container: ${PAGE_ROW} / inline-size; }
${pane} { --chat-gutter: ${GUTTER_REM.desktop}rem; flex: 1 1 0; min-width: ${CHAT_PANE_MIN_REM}rem; min-height: 0; max-height: 100%; display: flex; flex-direction: column; }
${at(CHAT_CLASS.gutter)} { padding-inline: var(--chat-gutter); }
${column} { width: 100%; max-width: ${COLUMN_REM.max}rem; min-width: ${COLUMN_REM.min}rem; margin-inline: auto; }
${header} { flex: none; display: flex; align-items: center; justify-content: space-between; gap: ${vars['space.4']}; min-height: ${BAR_HEIGHT}; padding-inline: var(--chat-gutter); border-bottom: ${vars['border.width']} solid ${vars['theme.border']}; }
${header}[data-welcome] { display: none; border-bottom: 0; }
${header} .${CHAT_CLASS.headerTitle} { flex: 1; min-width: 0; margin: 0; font-size: ${vars['font.size.lg']}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
${header} .${CHAT_CLASS.headerSummary} { flex: none; margin: 0; color: ${vars['theme.text-muted']}; font-size: ${vars['font.size.sm']}; white-space: nowrap; }
${historyButton} { display: none; }
${lead} { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; padding-block: ${vars['space.4']} ${vars['space.2']}; }
${lead} > .${CHAT_CLASS.column} { margin-block-start: auto; }
${thread} { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding-block: ${vars['space.4']}; }
${composer} { flex: none; padding-block: ${vars['space.2']} ${vars['space.4']}; }
${suggestions} { flex: 0 1 auto; min-height: 0; overflow-y: auto; transition: flex-grow ${vars['duration.fast']} ease-out; }
${suggestions}[data-open] { flex-grow: 1; }
${focusable}:focus { outline: none; }
${focusable}:focus-visible { outline: ${vars['focus.width']} solid ${vars['theme.focus']}; outline-offset: calc(-1 * ${vars['focus.width']}); }
@media (prefers-reduced-motion: reduce) { ${suggestions} { transition: none; } }
@media (forced-colors: active) { ${focusable}:focus-visible { outline-color: Highlight; } }
@container ${PAGE_ROW} (width < ${RAIL_TIER_FROM_REM}rem) {
${withoutPanel}
}
@media (height < ${SHORT_WINDOW_REM}rem) {
${withoutPanel}
}`;
