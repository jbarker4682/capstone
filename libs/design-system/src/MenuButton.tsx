import type { ReactNode } from 'react';
import { Button, Header, Menu, MenuItem, MenuSection, MenuTrigger, Popover } from 'react-aria-components';
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { Check, ChevronDown } from './icons.tsx';
import { useStyles } from './styles.ts';

export interface MenuButtonItem {
  id: string;
  label: string;
  onAction: () => void;
}

export interface MenuButtonProps {
  /** The trigger's visible content, which is also its accessible name, e.g. the signed-in person's name. */
  label: ReactNode;
  /** A line above the items, e.g. "Signed in as avery.collins"; it labels them as a group. */
  heading?: string;
  items: readonly MenuButtonItem[];
  /**
   * The id of the item that is the current choice, e.g. the person acting; when set, the menu is a choice between its
   * items (radio items, the current one checked).
   */
  selected?: string;
}

const trigger = '[data-ds] .ds-menu-trigger';
const item = '[data-ds] .ds-menu-item';

// react-aria gives the trigger aria-haspopup and aria-expanded, moves focus into the menu on open (arrow keys move
// between items, Escape closes), and returns focus to the trigger on close. The trigger's focus ring is drawn inside
// it: a page can put the trigger flush with the window's edge (the host's name menu), which would clip a ring outside
export const menuButtonCss = `${trigger} { display: inline-flex; align-items: center; gap: ${vars['space.2']}; min-height: 2.75rem; padding-inline: ${vars['space.3']}; font: inherit; border: ${vars['border.width']} solid transparent; border-radius: ${vars['radius.md']}; background: transparent; color: ${vars['theme.text']}; cursor: pointer; }
${trigger}[data-hovered], ${trigger}[data-pressed] { background: color-mix(in srgb, ${vars['theme.text']} 7%, transparent); }
[data-ds] .ds-menu-popover { min-width: max(var(--trigger-width), 13.75rem); background: ${vars['theme.surface']}; color: ${vars['theme.text']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; box-shadow: ${vars['theme.shadow']}; font-family: ${vars['font.family.sans']}; }
[data-ds] .ds-menu { padding: ${vars['space.1']}; outline: none; }
[data-ds] .ds-menu-heading { padding: ${vars['space.2']}; font-size: ${vars['font.size.sm']}; color: ${vars['theme.text-muted']}; }
${item} { display: flex; align-items: center; min-height: 2.75rem; padding-inline: ${vars['space.2']}; border-radius: ${vars['radius.sm']}; cursor: pointer; outline: none; }
${item}[data-focused] { background: ${vars['theme.accent']}; color: ${vars['theme.accent-text']}; }
[data-ds] .ds-menu-check { display: inline-flex; flex: none; width: ${vars['space.4']}; margin-inline-end: ${vars['space.2']}; }
${focusRing(trigger)}
${trigger}[data-focus-visible] { outline-offset: calc(-1 * ${vars['focus.width']}); }
${preferences(trigger)}
${preferences(item)}`;

// With `selected`, react-aria's single selection makes each item a menuitemradio with aria-checked; the items in the
// heading's section share the menu's selection, since the section sets no selection mode of its own. The click still
// runs the item's onAction, and the selection stays the one given, so the caller decides what a choice changes
export function MenuButton({ label, heading, items, selected }: MenuButtonProps) {
  useStyles('menu-button', menuButtonCss);
  const selectionMode = selected === undefined ? 'none' : 'single';
  const menuItems = items.map(({ id, label: itemLabel, onAction }) => (
    <MenuItem key={id} id={id} textValue={itemLabel} onAction={onAction} className="ds-menu-item">
      {({ isSelected }) => (
        <>
          {/* A fixed space for the check, so the labels line up whichever item is checked */}
          {selectionMode === 'single' && <span className="ds-menu-check">{isSelected && <Check />}</span>}
          {itemLabel}
        </>
      )}
    </MenuItem>
  ));
  return (
    <MenuTrigger>
      <Button className="ds-menu-trigger">
        {label}
        <ChevronDown />
      </Button>
      <Popover placement="bottom end" className="ds-menu-popover">
        <Menu className="ds-menu" selectionMode={selectionMode} selectedKeys={selected === undefined ? [] : [selected]}>
          {heading === undefined ? (
            menuItems
          ) : (
            <MenuSection>
              <Header className="ds-menu-heading">{heading}</Header>
              {menuItems}
            </MenuSection>
          )}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
