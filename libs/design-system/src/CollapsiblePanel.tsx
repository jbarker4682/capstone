import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { mergeProps, useFocusRing, useMove } from 'react-aria';
import { Button, Dialog, Disclosure, DisclosurePanel, Modal, ModalOverlay } from 'react-aria-components';
import { focusRing, layer, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { ChevronLeftIcon, ChevronRightIcon } from './icons.tsx';
import { remPixels } from './rem-pixels.ts';
import { fullHeight, shortWindow } from './Root.tsx';
import { useStyles } from './styles.ts';

/** The open panel's widths, as rem lengths (e.g. `'13.75rem'`). */
interface PanelResize {
  min: string;
  max: string;
  initial: string;
}

/** The widths, in rem, of the row holding the panel and its content, at which the panel changes form (see `tiers`). */
export interface CollapsiblePanelTiers {
  /** The CSS container name the page gives that row (`container: <name> / inline-size`). */
  readonly container: string;
  /** Below this row width the panel shows only a rail, whose button opens the drawer. */
  readonly railBelow: number;
  /** Below this row width the rail is hidden too, and the page opens the drawer from a control of its own. */
  readonly hiddenBelow: number;
  /** The content's minimum width: the open panel never grows past the row's width less this. */
  readonly contentMin: number;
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
  /**
   * Shown under the toggle while the panel is closed, e.g. an icon-only New Chat button. With `tiers` the drawer's rail
   * shows it too (one of the two at a time), so it holds no ids or refs.
   */
  rail?: ReactNode;
  /** Shown in the bar after the toggle (and heading) while the panel is open, filling the rest of the line, e.g. a New Chat button. */
  action?: ReactNode;
  /**
   * Adds a draggable edge after the panel (the APG window splitter): drag it or use the arrow keys to resize the open
   * panel between `min` and `max`; past `min` the panel closes to its rail, and Enter closes and reopens it.
   */
  resizable?: PanelResize;
  /**
   * Fits the panel to the row that holds it rather than to the window: from `railBelow` up it is the panel above,
   * beside the content; from `hiddenBelow` up only a rail, whose button opens the drawer; below that, and on a window
   * under 30rem high, nothing. Width never changes the user's open or closed choice, so a wider row shows it again.
   * Without tiers the panel follows the window (`fullHeight`).
   */
  tiers?: CollapsiblePanelTiers;
  /**
   * The panel opened over the page as a drawer: a modal dialog from the inline-start edge, at full height, for a row
   * with no room for it. While it is open, `action` and `children` render only inside it.
   */
  drawerOpen?: boolean;
  /**
   * Hears the rail's button ask to open the drawer, and Escape, the backdrop or the drawer's own toggle close it. A
   * function property, not a method, since the panel passes it on to the drawer's parts unbound.
   */
  onDrawerOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

// The closed panel's rail (4rem), the open panel's width without a resize edge, and one arrow-key step
const RAIL_REM = 4;
const OPEN_REM = 17.5;
const KEY_STEP_REM = 1;
// The resize edge's grab zone overlaps the panel by 0.25rem and the content by 1.25rem; its 2px line sits on the
// panel's border, so the line is where the border is and the content starts right at the border
const EDGE_REM = { over: 0.25, past: 1.25 };
// The backdrop left beside the drawer: a touch target's width (44px), to tap it closed
const DRAWER_GAP_REM = 2.75;

const panel = '[data-ds] .ds-collapsible';
const separator = '[data-ds] .ds-collapsible-separator';
const drawerRail = '[data-ds] .ds-collapsible-drawer-rail';
const drawer = '[data-ds] .ds-collapsible-drawer';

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
// space under the rail. The resize edge lies over the panel's border, a layer above the content beside it. The drawer's
// rail looks like the closed panel and shows only through the tier rules. The drawer slides in from the inline-start
// edge only when the reader allows motion; its keyframes have one name in every bundle, all with the same frames
export const collapsiblePanelCss = `${panel}, ${drawerRail} { flex: 0 0 ${RAIL_REM}rem; min-width: 0; display: flex; flex-direction: column; border-inline-end: ${vars['border.width']} solid ${vars['theme.border']}; font-family: ${vars['font.family.sans']}; color: ${vars['theme.text']}; }
${drawerRail} { display: none; }
${panel}[data-expanded] { flex-basis: 100%; }
${panel}-area { flex: 1; min-height: 0; display: flex; flex-direction: column; }
${panel}-bar { display: flex; align-items: center; gap: ${vars['space.3']}; min-height: ${BAR_HEIGHT}; box-sizing: border-box; padding-inline: ${vars['space.3']}; border-bottom: ${vars['border.width']} solid ${vars['theme.border']}; }
${panel}:not([data-expanded]) .ds-collapsible-bar, ${drawerRail} .ds-collapsible-bar { justify-content: center; padding-inline: ${vars['space.1']}; }
${panel}-heading { margin: 0; font-size: ${vars['font.size.md']}; font-weight: ${vars['font.weight.medium']}; }
${panel}-action { flex: 1; min-width: 0; display: flex; }
${panel}-action > * { flex: 1; }
${panel}-toggle { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 2.75rem; height: 2.75rem; padding: 0; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.sm']}; background: transparent; color: ${vars['theme.text']}; cursor: pointer; }
${panel}-toggle[data-hovered] { background: color-mix(in srgb, ${vars['theme.text']} 7%, transparent); }
${panel}-rail { display: flex; flex-direction: column; align-items: center; gap: ${vars['space.3']}; padding: ${vars['space.3']} ${vars['space.1']}; }
${panel}-content { display: flex; flex-direction: column; gap: ${vars['space.2']}; }
${panel}[data-expanded] .ds-collapsible-content { padding: ${vars['space.3']}; }
${separator} { display: none; flex: none; position: relative; z-index: ${layer.inPage}; width: ${EDGE_REM.over + EDGE_REM.past}rem; margin-inline-start: -${EDGE_REM.over}rem; margin-inline-end: -${EDGE_REM.past}rem; cursor: col-resize; touch-action: none; outline: none; }
${separator}::before { content: ''; position: absolute; inset-block: 0; inset-inline-start: calc(${EDGE_REM.over}rem - ${vars['border.width']}); width: calc(2 * ${vars['border.width']}); background: transparent; }
${separator}:hover::before, ${separator}[data-focus-visible]::before, ${separator}[data-moving]::before { background: ${vars['theme.accent']}; }
@media ${fullHeight} {
${panel} { max-height: 100%; }
${panel}[data-expanded] { flex-basis: ${OPEN_REM}rem; }
${panel}--resizable[data-expanded] { flex-basis: var(--ds-panel-width); }
${panel}[data-expanded] .ds-collapsible-content { flex: 1; min-height: 0; overflow-y: auto; }
${separator} { display: flex; }
}
${drawer}-backdrop { position: fixed; inset: 0; z-index: ${layer.modal}; display: flex; background: color-mix(in srgb, ${vars['theme.text']} 40%, transparent); }
${drawer} { display: flex; flex-direction: column; width: ${OPEN_REM}rem; max-width: calc(100% - ${DRAWER_GAP_REM}rem); border-inline-end: ${vars['border.width']} solid ${vars['theme.border']}; background: ${vars['theme.surface']}; color: ${vars['theme.text']}; box-shadow: ${vars['theme.shadow']}; font-family: ${vars['font.family.sans']}; }
${drawer}--resizable { width: var(--ds-panel-width); }
${panel}-dialog { flex: 1; min-height: 0; display: flex; flex-direction: column; outline: none; }
${drawer} .ds-collapsible-content { flex: 1; min-height: 0; overflow-y: auto; padding: ${vars['space.3']}; }
@keyframes ds-collapsible-drawer-in { from { transform: translateX(-100%); } }
@keyframes ds-collapsible-drawer-in-rtl { from { transform: translateX(100%); } }
@media (prefers-reduced-motion: no-preference) {
${drawer}[data-entering] { animation: ds-collapsible-drawer-in ${vars['duration.fast']} ease-out; }
${drawer}[data-entering]:dir(rtl) { animation-name: ds-collapsible-drawer-in-rtl; }
}
${focusRing(`${panel}-toggle`)}
${focusRing(separator)}
${focusRing(`${panel}-dialog`)}
${preferences(`${panel}-toggle`)}
${preferences(separator)}
${preferences(drawer)}`;

const tiersKey = ({ container, railBelow, hiddenBelow, contentMin }: CollapsiblePanelTiers): string => `${container}:${railBelow}:${hiddenBelow}:${contentMin}`;

/**
 * The tier rules for one set of widths. A container query takes no `var()`, so the widths are written in as rem
 * lengths, and each set has its own style sheet, selecting the parts that carry its key. They outrank the window rules
 * above (one more attribute in every selector), so the row's width alone decides: from `railBelow` the panel as on a
 * full-height window, never wider than the row less the content's minimum; below it the panel and its edge are gone,
 * and from `hiddenBelow` the drawer's rail stands in; on a short window nothing shows
 */
export function collapsiblePanelTiersCss(tiers: CollapsiblePanelTiers): string {
  const key = tiersKey(tiers);
  const tiered = `${panel}[data-ds-tiers="${key}"]`;
  const edge = `${separator}[data-ds-tiers="${key}"]`;
  const rail = `${drawerRail}[data-ds-tiers="${key}"]`;
  const { container, railBelow, hiddenBelow, contentMin } = tiers;
  return `@container ${container} (width >= ${railBelow}rem) {
${tiered} { max-height: 100%; max-width: calc(100cqi - ${contentMin}rem); }
${tiered}[data-expanded] { flex-basis: ${OPEN_REM}rem; }
${tiered}.ds-collapsible--resizable[data-expanded] { flex-basis: var(--ds-panel-width); }
${tiered}[data-expanded] .ds-collapsible-content { flex: 1; min-height: 0; overflow-y: auto; }
${edge} { display: flex; }
}
@container ${container} (width < ${railBelow}rem) { ${tiered}, ${edge} { display: none; } }
@container ${container} (${hiddenBelow}rem <= width < ${railBelow}rem) { ${rail} { display: flex; } }
@media ${shortWindow} { ${tiered}, ${edge}, ${rail} { display: none; } }`;
}

function TierStyles({ tiers }: { tiers: CollapsiblePanelTiers }) {
  useStyles(`collapsible-panel-tiers:${tiersKey(tiers)}`, collapsiblePanelTiersCss(tiers));
  return null;
}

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

/** The attribute the tier rules select a panel's parts by; none without tiers. */
interface TierMark {
  'data-ds-tiers'?: string;
}

interface SeparatorProps extends Resizing {
  label: string;
  controls: string;
  mark: TierMark;
}

// The CSS default size of one rem, used until the browser's own is measured (a server render has no browser to ask)
const DEFAULT_REM_PIXELS = 16;

function Separator({ label, controls, mark, ...resizing }: SeparatorProps) {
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
      {...mark}
      {...(isFocusVisible && { 'data-focus-visible': '' })}
      {...(moving && { 'data-moving': '' })}
      {...mergeProps(props, focusProps)}
    />
  );
}

export function CollapsiblePanel({
  label,
  heading,
  showLabel,
  hideLabel,
  defaultExpanded = true,
  rail,
  action,
  resizable,
  tiers,
  drawerOpen = false,
  onDrawerOpenChange,
  children,
}: CollapsiblePanelProps) {
  useStyles('collapsible-panel', collapsiblePanelCss);
  const id = useId();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [width, setWidth] = useState(resizable === undefined ? 0 : remOf(resizable.initial));
  // A custom property is not in CSSProperties, so the declared type adds it rather than casting
  const style: CSSProperties & Record<'--ds-panel-width', string> = { '--ds-panel-width': `${width}rem` };
  const mark: TierMark = tiers === undefined ? {} : { 'data-ds-tiers': tiersKey(tiers) };
  return (
    <>
      {tiers !== undefined && <TierStyles tiers={tiers} />}
      <Disclosure
        isExpanded={expanded}
        onExpandedChange={setExpanded}
        className={resizable === undefined ? 'ds-collapsible' : 'ds-collapsible ds-collapsible--resizable'}
        {...mark}
        {...(resizable !== undefined && { style })}
      >
        {({ isExpanded }) => (
          <aside id={id} aria-label={label} className="ds-collapsible-area">
            <div className="ds-collapsible-bar">
              <Button slot="trigger" aria-label={isExpanded ? hideLabel : showLabel} className="ds-collapsible-toggle">
                {isExpanded ? <ChevronLeftIcon /> : <ChevronRightIcon />}
              </Button>
              {isExpanded && heading !== undefined && <h2 className="ds-collapsible-heading">{heading}</h2>}
              {/* While the drawer is open its copy is the only one, so ids and refs inside stay unique */}
              {isExpanded && action !== undefined && !drawerOpen && <div className="ds-collapsible-action">{action}</div>}
            </div>
            {!isExpanded && rail !== undefined && <div className="ds-collapsible-rail">{rail}</div>}
            <DisclosurePanel className="ds-collapsible-content">{!drawerOpen && children}</DisclosurePanel>
          </aside>
        )}
      </Disclosure>
      {resizable !== undefined && (
        <Separator
          label={label}
          controls={id}
          mark={mark}
          expanded={expanded}
          setExpanded={setExpanded}
          width={width}
          setWidth={setWidth}
          bounds={{ min: remOf(resizable.min), max: remOf(resizable.max) }}
        />
      )}
      {tiers !== undefined && (
        <DrawerRail label={label} showLabel={showLabel} rail={rail} drawerOpen={drawerOpen} onDrawerOpenChange={onDrawerOpenChange} mark={mark} />
      )}
      <Drawer
        label={label}
        heading={heading}
        hideLabel={hideLabel}
        action={action}
        drawerOpen={drawerOpen}
        onDrawerOpenChange={onDrawerOpenChange}
        width={resizable === undefined ? undefined : style}
      >
        {children}
      </Drawer>
    </>
  );
}

interface DrawerRailProps {
  label: string;
  showLabel: string;
  rail: ReactNode;
  drawerOpen: boolean;
  onDrawerOpenChange: ((open: boolean) => void) | undefined;
  mark: TierMark;
}

// The closed panel's look, standing in for the panel where the row has no room for it open; its button opens the
// drawer instead of the panel, so the user's own open or closed choice stays as it was
function DrawerRail({ label, showLabel, rail, drawerOpen, onDrawerOpenChange, mark }: DrawerRailProps) {
  return (
    <div className="ds-collapsible-drawer-rail" {...mark}>
      <aside aria-label={label} className="ds-collapsible-area">
        <div className="ds-collapsible-bar">
          <Button aria-label={showLabel} aria-expanded={drawerOpen} aria-haspopup="dialog" onPress={() => onDrawerOpenChange?.(true)} className="ds-collapsible-toggle">
            <ChevronRightIcon />
          </Button>
        </div>
        {rail !== undefined && <div className="ds-collapsible-rail">{rail}</div>}
      </aside>
    </div>
  );
}

interface DrawerProps {
  label: string;
  heading: string | undefined;
  hideLabel: string;
  action: ReactNode;
  drawerOpen: boolean;
  onDrawerOpenChange: ((open: boolean) => void) | undefined;
  /** A resizable panel's width, so the drawer opens as wide as the panel; the default width otherwise. */
  width: (CSSProperties & Record<'--ds-panel-width', string>) | undefined;
  children: ReactNode;
}

// react-aria's modal: Escape and the backdrop close it, focus stays inside it and returns to the control that opened
// it. It is portalled to the root, outside the row, so a wider window leaves it open until it closes
function Drawer({ label, heading, hideLabel, action, drawerOpen, onDrawerOpenChange, width, children }: DrawerProps) {
  return (
    <ModalOverlay isOpen={drawerOpen} {...(onDrawerOpenChange !== undefined && { onOpenChange: onDrawerOpenChange })} isDismissable className="ds-collapsible-drawer-backdrop">
      <Modal className={width === undefined ? 'ds-collapsible-drawer' : 'ds-collapsible-drawer ds-collapsible-drawer--resizable'} {...(width !== undefined && { style: width })}>
        <Dialog aria-label={label} className="ds-collapsible-dialog">
          <div className="ds-collapsible-bar">
            <Button slot="close" aria-label={hideLabel} className="ds-collapsible-toggle">
              <ChevronLeftIcon />
            </Button>
            {heading !== undefined && <h2 className="ds-collapsible-heading">{heading}</h2>}
            {action !== undefined && <div className="ds-collapsible-action">{action}</div>}
          </div>
          <div className="ds-collapsible-content">{children}</div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
