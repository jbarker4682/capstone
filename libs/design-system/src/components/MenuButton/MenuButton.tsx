import { Button, Header, Menu, MenuItem, MenuSection, MenuTrigger, Popover } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { CheckIcon } from '../icons/CheckIcon.tsx';
import { ChevronDownIcon } from '../icons/ChevronDownIcon.tsx';
import { MENU_BUTTON_CSS } from './styles.ts';
import type { MenuButtonProps } from './types.ts';

// With `selected`, react-aria's single selection makes each item a menuitemradio with aria-checked; the items in the
// heading's section share the menu's selection, since the section sets no selection mode of its own. The click still
// runs the item's onAction, and the selection stays the one given, so the caller decides what a choice changes
export function MenuButton({ label, heading, items, selected }: MenuButtonProps) {
  useStyles('menu-button', MENU_BUTTON_CSS);
  const selectionMode = selected === undefined ? 'none' : 'single';
  const menuItems = items.map(({ id, label: itemLabel, onAction }) => (
    <MenuItem key={id} id={id} textValue={itemLabel} onAction={onAction} className="ds-menu-item">
      {({ isSelected }) => (
        <>
          {/* A fixed space for the check, so the labels line up whichever item is checked */}
          {selectionMode === 'single' && <span className="ds-menu-check">{isSelected && <CheckIcon />}</span>}
          {itemLabel}
        </>
      )}
    </MenuItem>
  ));

  return (
    <MenuTrigger>
      <Button className="ds-menu-trigger">
        {label}
        <ChevronDownIcon />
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
