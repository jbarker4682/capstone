import { useId, useState, type CSSProperties } from 'react';
import { Button, Disclosure, DisclosurePanel } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { ChevronLeftIcon } from '../icons/ChevronLeftIcon.tsx';
import { ChevronRightIcon } from '../icons/ChevronRightIcon.tsx';
import { Drawer } from './components/Drawer/Drawer.tsx';
import { DrawerRail } from './components/DrawerRail/DrawerRail.tsx';
import { Separator } from './components/Separator/Separator.tsx';
import { TierStyles } from './components/TierStyles/TierStyles.tsx';
import { remOf } from './functions/rem-of.ts';
import { tiersKey } from './functions/tiers-key.ts';
import { COLLAPSIBLE_PANEL_CSS } from './styles.ts';
import type { CollapsiblePanelProps, TierMark } from './types.ts';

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
  useStyles('collapsible-panel', COLLAPSIBLE_PANEL_CSS);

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
        <DrawerRail
          label={label}
          showLabel={showLabel}
          rail={rail}
          drawerOpen={drawerOpen}
          onDrawerOpenChange={onDrawerOpenChange}
          mark={mark}
        />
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
