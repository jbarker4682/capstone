import { useStyles } from '../../hooks/use-styles.ts';
import { ICON_CSS } from './styles.ts';
import type { IconProps } from './types.ts';

export function Icon({ path }: IconProps) {
  useStyles('icon', ICON_CSS);

  return (
    <svg className="ds-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
