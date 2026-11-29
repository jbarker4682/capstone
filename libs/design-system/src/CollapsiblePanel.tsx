import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { mergeProps, useFocusRing, useMove } from 'react-aria';
import { Button, Disclosure, DisclosurePanel } from 'react-aria-components';
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { ChevronLeftIcon, ChevronRightIcon } from './icons.tsx';
import { remPixels } from './rem-pixels.ts';
import { fullHeight } from './Root.tsx';
import { useStyles } from './styles.ts';

/** The open panel's widths, as rem lengths (e.g. `'13.75rem'`). */
interface PanelResize {
  min: string;
  max: string;
  initial: string;
}

export interface CollapsiblePanelProps {
  /** The side panel's landmark name, e.g. "Chat history". */
  label: string;
  /** A visible heading (an h2) beside the toggle in the open panel, e.g. "Conversations". */
  heading?: string;
  /** The toggle's name while closed, e.g. "Show chat history". */
  showLabel: string;
  /** The toggle's name while open, e.g. "Hide chat history". */
  hideLabel: string;
  /** Default open. */
  defaultExpanded?: boolean;
  /** Shown under the toggle while the panel is closed, e.g. an icon-only New Chat button. */
  rail?: ReactNode;
  /** Shown in the bar after the toggle (and heading) while the panel is open, filling the rest of the line, e.g. a New Chat button. */
  action?: ReactNode;
  /**
   * Adds a draggable edge after the panel (the APG window splitter): drag it or use the arrow keys to resize the open
   * panel between `min` and `max`; past `min` the panel closes to its rail, and Enter closes and reopens it.
   */
  resizable?: PanelResize;
  children: ReactNode;
}

// The closed panel's rail (4rem) and one arrow-key step
const RAIL_REM = 4;
const KEY_STEP_REM = 1;

const panel = '[data-ds] .ds-collapsible';
const separator = '[data-ds] .ds-collapsible-separator';

/**
 * The bar's height, its bottom border included: a 44px control with `space.3` above and below. A header beside the
 * panel takes this height too, so the two bottom borders form one line.
 */
export const BAR_HEIGHT = `calc(2.75rem + 2 * ${vars['space.3']})`;

// The toggle is react-aria's Disclosure trigger, so it carries aria-expanded and aria-controls for the panel, and the
// closed panel is hidden from everyone, not only from sight. Disclosure's own element is the flex item and carries
// data-expanded while open (react-aria-components Disclosure.mjs:127). On a full-height window the open panel is
// 17.5rem (or its resized width) beside the content and its children scroll inside it; on a smaller one the open
// panel spans its row, so the content beside it wraps below (WCAG 1.4.10), and the resize edge is hidden. The bar's
// bottom border spans the panel, closed too, as the divider above its content. Only the open content is padded: the
// closed one is hidden="until-found" (react-aria useDisclosure.mjs:33), which keeps its box, so padding would leave
// space under the rail
export const collapsiblePanelCss = `${panel} { flex: 0 0 ${RAIL_REM}rem; min-width: 0; display: flex; flex-direction: column; border-inline-end: ${vars['border.width']} solid ${vars['theme.border']}; font-family: ${vars['font.family.sans']}; color: ${vars['theme.text']}; }
${panel}[data-expanded] { flex-basis: 100%; }
${panel}-area { flex: 1; min-height: 0; display: flex; flex-direction: column; }
${panel}-bar { display: flex; align-items: center; gap: ${vars['space.2']}; min-height: ${BAR_HEIGHT}; box-sizing: border-box; padding-inline: ${vars['space.3']}; border-bottom: ${vars['border.width']} solid ${vars['theme.border']}; }
${panel}:not([data-expanded]) .ds-collapsible-bar { justify-content: center; padding-inline: ${vars['space.1']}; }
${panel}-heading { margin: 0; font-size: ${vars['font.size.md']}; font-weight: ${vars['font.weight.medium']}; }
${panel}-action { flex: 1; min-width: 0; display: flex; }
${panel}-action > * { flex: 1; }
${panel}-toggle { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 2.75rem; height: 2.75rem; padding: 0; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.sm']}; background: transparent; color: ${vars['theme.text']}; cursor: pointer; }
${panel}-toggle[data-hovered] { background: color-mix(in srgb, ${vars['theme.text']} 7%, transparent); }
${panel}-rail { display: flex; flex-direction: column; align-items: center; gap: ${vars['space.2']}; padding: ${vars['space.3']} ${vars['space.1']}; }
${panel}-content { display: flex; flex-direction: column; gap: ${vars['space.2']}; }
${panel}[data-expanded] .ds-collapsible-content { padding: ${vars['space.3']}; }
${separator} { display: none; flex: none; width: 1.5rem; justify-content: center; cursor: col-resize; touch-action: none; outline: none; }
${separator}::before { content: ''; width: calc(2 * ${vars['border.width']}); background: transparent; }
${separator}:hover::before, ${separator}[data-focus-visible]::before, ${separator}[data-moving]::before { background: ${vars['theme.accent']}; }
@media ${fullHeight} {
${panel} { max-height: 100%; }
${panel}[data-expanded] { flex-basis: 17.5rem; }
${panel}--resizable[data-expanded] { flex-basis: var(--ds-panel-width); }
${panel}[data-expanded] .ds-collapsible-content { flex: 1; min-height: 0; overflow-y: auto; }
${separator} { display: flex; }
}
${focusRing(`${panel}-toggle`)}
${focusRing(separator)}
${preferences(`${panel}-toggle`)}
${preferences(separator)}`;

const remOf = (length: string): number => Number.parseFloat(length);

interface Resizing {
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  width: number;
  setWidth: (width: number) => void;
  bounds: { min: number; max: number };
}

// The width a move asks for: a key moves one step and reopens a closed panel at its minimum; a drag follows the
// pointer from where it started, so dragging back out of the rail reopens the panel once it passes the minimum
function useResize({ expanded, setExpanded, width, setWidth, bounds }: Resizing) {
  const dragged = useRef(width);
  const [moving, setMoving] = useState(false);
  const apply = (next: number) => {
    dragged.current = Math.min(bounds.max, next);
    if (next < bounds.min) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    setWidth(dragged.current);
  };
  const { moveProps } = useMove({
    onMoveStart: () => {
      dragged.current = expanded ? width : RAIL_REM;
      setMoving(true);
    },
    onMove: ({ deltaX, pointerType }) => {
      if (pointerType !== 'keyboard') {
        apply(dragged.current + deltaX / remPixels());
        return;
      }
      const step = Math.sign(deltaX) * KEY_STEP_REM;
      apply(!expanded && step > 0 ? bounds.min : dragged.current + step);
    },
    onMoveEnd: () => setMoving(false),
  });
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    setExpanded(!expanded);
  };
  return { props: mergeProps(moveProps, { onKeyDown }), moving };
}

interface SeparatorProps extends Resizing {
  label: string;
  controls: string;
}

// The CSS default size of one rem, used until the browser's own is measured (a server render has no browser to ask)
const DEFAULT_REM_PIXELS = 16;

function Separator({ label, controls, ...resizing }: SeparatorProps) {
  const { props, moving } = useResize(resizing);
  const { focusProps, isFocusVisible } = useFocusRing();
  const [pixelsPerRem, setPixelsPerRem] = useState(DEFAULT_REM_PIXELS);
  useEffect(() => setPixelsPerRem(remPixels()), []);
  const pixels = (rem: number) => Math.round(rem * pixelsPerRem);
  return (
    // The APG window splitter: a focusable separator whose value is the panel's width
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label}`}
      aria-controls={controls}
      aria-valuemin={0}
      aria-valuemax={pixels(resizing.bounds.max)}
      aria-valuenow={resizing.expanded ? pixels(resizing.width) : 0}
      tabIndex={0}
      className="ds-collapsible-separator"
      {...(isFocusVisible && { 'data-focus-visible': '' })}
      {...(moving && { 'data-moving': '' })}
      {...mergeProps(props, focusProps)}
    />
  );
}

export function CollapsiblePanel({ label, heading, showLabel, hideLabel, defaultExpanded = true, rail, action, resizable, children }: CollapsiblePanelProps) {
  useStyles('collapsible-panel', collapsiblePanelCss);
  const id = useId();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [width, setWidth] = useState(resizable === undefined ? 0 : remOf(resizable.initial));
  // A custom property is not in CSSProperties, so the declared type adds it rather than casting
  const style: CSSProperties & Record<'--ds-panel-width', string> = { '--ds-panel-width': `${width}rem` };
  return (
    <>
      <Disclosure
        isExpanded={expanded}
        onExpandedChange={setExpanded}
        className={resizable === undefined ? 'ds-collapsible' : 'ds-collapsible ds-collapsible--resizable'}
        {...(resizable !== undefined && { style })}
      >
        {({ isExpanded }) => (
          <aside id={id} aria-label={label} className="ds-collapsible-area">
            <div className="ds-collapsible-bar">
              <Button slot="trigger" aria-label={isExpanded ? hideLabel : showLabel} className="ds-collapsible-toggle">
                {isExpanded ? <ChevronLeftIcon /> : <ChevronRightIcon />}
              </Button>
              {isExpanded && heading !== undefined && <h2 className="ds-collapsible-heading">{heading}</h2>}
              {isExpanded && action !== undefined && <div className="ds-collapsible-action">{action}</div>}
            </div>
            {!isExpanded && rail !== undefined && <div className="ds-collapsible-rail">{rail}</div>}
            <DisclosurePanel className="ds-collapsible-content">{children}</DisclosurePanel>
          </aside>
        )}
      </Disclosure>
      {resizable !== undefined && (
        <Separator
          label={label}
          controls={id}
          expanded={expanded}
          setExpanded={setExpanded}
          width={width}
          setWidth={setWidth}
          bounds={{ min: remOf(resizable.min), max: remOf(resizable.max) }}
        />
      )}
    </>
  );
}
